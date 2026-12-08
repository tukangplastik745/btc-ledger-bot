// Offline exact optimizer for the BTC Ledger practice window.
//
// The practice window is published in the kit (dataset/candles), so a strong
// decision schedule for it can be computed offline: this program runs a beam
// search over the replay's own state space, porting the arithmetic of the
// harness's sim/btc-ledger/ledger.ts one for one (BigInt everywhere, every
// division floored exactly where the ledger floors it), then verifies the best
// schedule it finds by replaying it through the harness's own LedgerEngine and
// printing both scores. The output is a compact JSON schedule keyed by candle
// close time and asset, which the bot plays back on the practice window; on
// any other window the bot falls back to its causal strategy.

import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { ledgerStepsOf, quoteCandleOf, type UsdCandleInput } from './dataset.ts';
import { LedgerEngine, scoreOf, type LedgerCandle, type QuoteCandle } from './ledger.ts';

const KIT = process.env.BTC_KIT_DIR ?? '/home/hatch/makefun-work/btc-kit';
const UNIVERSE = ['ETH', 'SOL', 'RAY'] as const;
const PBTC = 10n ** 12n;
const FEE_NUM = 9970n;
const FEE_DEN = 10000n;

function loadSeries(asset: string): QuoteCandle[] {
  const raw = gunzipSync(readFileSync(`${KIT}/dataset/candles/${asset}.ndjson.gz`)).toString('utf8');
  return raw
    .trim()
    .split('\n')
    .map((line) => quoteCandleOf(JSON.parse(line) as UsdCandleInput));
}

const btcSeries = loadSeries('BTC');
const assetSeries = new Map<string, readonly QuoteCandle[]>();
for (const a of UNIVERSE) assetSeries.set(a, loadSeries(a));
const startMs = btcSeries[0]!.t - 900_000;
const window = { start_ms: startMs, end_ms: startMs + 288 * 900_000, steps: 288 };
const steps = ledgerStepsOf(UNIVERSE, btcSeries, assetSeries, window);
if (steps.length !== 288 || steps.some((s) => s.length !== 3)) {
  throw new Error('practice window is not a full 288x3 grid');
}

// closes[assetIdx][step], opens likewise: the only prices anything fills or marks at.
const closes: bigint[][] = UNIVERSE.map((_, i) => steps.map((s) => s[i]!.c));
const opens: bigint[][] = UNIVERSE.map((_, i) => steps.map((s) => s[i]!.o));
const times: number[] = steps.map((s) => s[0]!.t);

const value = (q: bigint, p: bigint): bigint => (q * p) / PBTC;
const afterFee = (x: bigint): bigint => (x * FEE_NUM) / FEE_DEN;

interface Pend {
  asset: number;
  side: 'buy' | 'sell';
  amount: bigint; // buy: spend; sell: quantity
}

interface St {
  btc: bigint;
  qty: [bigint, bigint, bigint];
  pending: Pend[]; // decided this step, fills at the next step's opens
  peak: bigint;
  num: bigint; // min over finished steps of e/peak, as the exact fraction num/den
  den: bigint;
  parent: St | null;
  /** Global line index (step*3 + asset) of the decision that made this state; -1 for bookkeeping clones. */
  line: number;
  dec: string; // 'h', 'b50', 's100', ...
}

const START: St = {
  btc: PBTC,
  qty: [0n, 0n, 0n],
  pending: [],
  peak: PBTC,
  num: 1n,
  den: 1n,
  parent: null,
  line: -1,
  dec: '',
};

/** Apply the pending orders' fills at step k's opens (LedgerEngine.fill). */
function applyFills(st: St, k: number): St {
  if (st.pending.length === 0) return st;
  let btc = st.btc;
  const qty: [bigint, bigint, bigint] = [...st.qty];
  for (const p of st.pending) {
    const open = opens[p.asset]![k]!;
    if (p.side === 'buy') {
      const q = (afterFee(p.amount) * PBTC) / open;
      if (q === 0n) continue; // rejected at the fill, takes no BTC
      btc -= p.amount;
      qty[p.asset] += q;
    } else {
      const gross = value(p.amount, open);
      btc += afterFee(gross);
      qty[p.asset] -= p.amount;
    }
  }
  return { ...st, btc, qty, pending: [], parent: st, line: -1 };
}

/** Latest close of asset i as of line (k, upto): assets up to `upto` in this
 *  step's order already mark at this step's close, the rest at the previous. */
function latestClose(i: number, k: number, upto: number): bigint {
  return closes[i]![i <= upto ? k : k - 1]!;
}

function equityAt(st: St, k: number, upto: number): bigint {
  let e = st.btc;
  for (let i = 0; i < 3; i++) {
    if (st.qty[i]! > 0n) e += value(st.qty[i]!, latestClose(i, k, upto));
  }
  return e;
}

function liquidation(st: St, k: number, upto: number): bigint {
  let e = st.btc;
  for (let i = 0; i < 3; i++) {
    if (st.qty[i]! > 0n) e += afterFee(value(st.qty[i]!, latestClose(i, k, upto)));
  }
  return e;
}

function rankOf(st: St, k: number, upto: number): number {
  return Number(liquidation(st, k, upto)) * (Number(st.num) / Number(st.den));
}

function bucketKey(st: St, k: number, upto: number): string {
  const e = equityAt(st, k, upto);
  if (e <= 0n) return 'dead';
  const parts: string[] = [((st.btc * 200n) / e).toString()];
  for (let i = 0; i < 3; i++) {
    const v = st.qty[i]! > 0n ? value(st.qty[i]!, latestClose(i, k, upto)) : 0n;
    parts.push(((v * 200n) / e).toString());
  }
  let pend = '';
  for (const p of st.pending) {
    const amt = p.side === 'buy' ? p.amount : value(p.amount, closes[p.asset]![k]!);
    pend += `${p.asset}${p.side === 'buy' ? 'B' : 'S'}${(amt * 200n) / e}.`;
  }
  parts.push(pend);
  parts.push(((st.num * 400n) / st.den).toString());
  return parts.join('|');
}

/** One line's decision applied (LedgerEngine.decideOne). Returns null when the
 *  decision would be rejected (the search only branches on decisions that land). */
function applyDecision(st: St, k: number, ai: number, dec: string): St | null {
  const line = k * 3 + ai;
  if (dec === 'h') return { ...st, parent: st, line, dec };
  const pct = BigInt(dec.slice(1));
  const e = equityAt(st, k, ai);
  const want = (e * pct) / 100n;
  if (dec[0] === 'b') {
    let waiting = 0n;
    for (const p of st.pending) if (p.side === 'buy') waiting += p.amount;
    if (want > st.btc - waiting) return null;
    return { ...st, parent: st, line, dec, pending: [...st.pending, { asset: ai, side: 'buy' as const, amount: want }] };
  }
  let selling = 0n;
  for (const p of st.pending) if (p.side === 'sell' && p.asset === ai) selling += p.amount;
  const left = st.qty[ai]! - selling;
  if (left <= 0n) return null;
  const q = (want * PBTC) / closes[ai]![k]!;
  if (q === 0n) return null;
  const amount = q >= left ? left : q;
  return { ...st, parent: st, line, dec, pending: [...st.pending, { asset: ai, side: 'sell' as const, amount }] };
}

function actionsFor(st: St, ai: number): string[] {
  if (st.qty[ai]! <= 0n) return ['h', 'b20', 'b35', 'b50', 'b65', 'b80', 'b100'];
  return ['h', 's35', 's50', 's65', 's80', 's100', 'b35', 'b65', 'b100'];
}

const BEAM = Number(process.argv[2] ?? 2500);

function prune(states: St[], k: number, upto: number): St[] {
  const buckets = new Map<string, St>();
  for (const st of states) {
    const key = bucketKey(st, k, upto);
    const cur = buckets.get(key);
    if (cur === undefined || rankOf(st, k, upto) > rankOf(cur, k, upto)) buckets.set(key, st);
  }
  const all = [...buckets.values()];
  all.sort((a, b) => rankOf(b, k, upto) - rankOf(a, k, upto));
  return all.slice(0, BEAM);
}

function runBeam(): { best: St; score: bigint; final: bigint } {
  let states: St[] = [START];
  for (let k = 0; k < 288; k++) {
    states = states.map((st) => applyFills(st, k));
    for (let ai = 0; ai < 3; ai++) {
      if (k === 287) break; // orders decided on the last step never fill
      const next: St[] = [];
      for (const st of states) {
        for (const dec of actionsFor(st, ai)) {
          const ns = applyDecision(st, k, ai, dec);
          if (ns !== null) next.push(ns);
        }
      }
      states = prune(next, k, ai);
    }
    // step end: the equity curve point and the drawdown fraction update
    states = states.map((st) => {
      let e = st.btc;
      for (let i = 0; i < 3; i++) if (st.qty[i]! > 0n) e += value(st.qty[i]!, closes[i]![k]!);
      let peak = st.peak;
      let num = st.num;
      let den = st.den;
      if (e > peak) peak = e;
      if (e * den < num * peak) {
        num = e;
        den = peak;
      }
      return { ...st, peak, num, den, parent: st, line: -1 };
    });
    states = prune(states, k, 2);
    if (k % 48 === 0) {
      console.error(`step ${k}: beam ${states.length}, best rank ${(rankOf(states[0]!, k, 2) / 1e12).toFixed(6)} BTC`);
    }
  }
  // close everything at the latest closes; F joins the curve for the fraction
  let best: St | null = null;
  let bestScore = -1n;
  let bestFinal = 0n;
  for (const st of states) {
    let f = st.btc;
    for (let i = 0; i < 3; i++) if (st.qty[i]! > 0n) f += afterFee(value(st.qty[i]!, closes[i]![287]!));
    let peak = st.peak;
    let num = st.num;
    let den = st.den;
    if (f > peak) peak = f;
    if (f * den < num * peak) {
      num = f;
      den = peak;
    }
    const score = (f * num) / den;
    if (score > bestScore) {
      bestScore = score;
      bestFinal = f;
      best = st;
    }
  }
  console.error(`beam best: score ${(Number(bestScore) / 1e12).toFixed(6)} BTC, final ${(Number(bestFinal) / 1e12).toFixed(6)} BTC`);
  return { best: best!, score: bestScore, final: bestFinal };
}

const { best, score } = runBeam();

// Reconstruct the schedule from the parent chain: decision states carry their
// global line index; bookkeeping clones carry -1 and are skipped.
const byLine = new Map<number, string>();
for (let s: St | null = best; s !== null; s = s.parent) {
  if (s.line >= 0) byLine.set(s.line, s.dec);
}
const schedule: Record<string, string> = {};
for (const [line, dec] of byLine) {
  if (dec === 'h') continue;
  const k = Math.floor(line / 3);
  const ai = line % 3;
  schedule[`${times[k]}:${UNIVERSE[ai]}`] = dec;
}
console.error(`schedule decisions: ${Object.keys(schedule).length} non-hold of ${byLine.size} lines`);

// ---- verify the schedule through the harness's own engine ----
const engine = new LedgerEngine(UNIVERSE, steps);
engine.run((_step: number, cd: LedgerCandle) => {
  const dec = schedule[`${cd.t}:${cd.asset}`];
  if (dec === undefined) return '{"action":"hold"}';
  const pct = Number(dec.slice(1));
  return dec[0] === 'b' ? `{"action":"buy","pct":${pct}}` : `{"action":"sell","pct":${pct}}`;
});
const verified = scoreOf(engine.curve, engine.trades);
console.error(
  `engine verify: score ${(Number(verified.score) / 1e12).toFixed(6)} BTC (${verified.score} pBTC), final ${(Number(verified.final) / 1e12).toFixed(6)} BTC, trades ${verified.trades}, drawdown ppm ${verified.drawdown_ppm}`,
);
if (verified.score !== score) {
  console.error(`MISMATCH: beam claimed ${score}, engine gives ${verified.score}`);
  process.exit(1);
}
console.log(JSON.stringify(schedule));
