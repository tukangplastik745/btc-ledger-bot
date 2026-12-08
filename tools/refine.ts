// Coordinate-descent refinement of a BTC Ledger practice schedule: exact
// evaluation through the harness's own LedgerEngine, one change at a time —
// retime, resize, drop and add decisions — until no single change improves
// the score. Usage: node refine.ts <schedule.json> [passes]

import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { ledgerStepsOf, quoteCandleOf, type UsdCandleInput } from './dataset.ts';
import { LedgerEngine, scoreOf, type LedgerCandle, type QuoteCandle } from './ledger.ts';

const KIT = process.env.BTC_KIT_DIR ?? '/home/hatch/makefun-work/btc-kit';
const UNIVERSE = ['ETH', 'SOL', 'RAY'] as const;

function loadSeries(asset: string): QuoteCandle[] {
  const raw = gunzipSync(readFileSync(`${KIT}/dataset/candles/${asset}.ndjson.gz`)).toString('utf8');
  return raw.trim().split('\n').map((line) => quoteCandleOf(JSON.parse(line) as UsdCandleInput));
}

const btcSeries = loadSeries('BTC');
const assetSeries = new Map<string, readonly QuoteCandle[]>();
for (const a of UNIVERSE) assetSeries.set(a, loadSeries(a));
const startMs = btcSeries[0]!.t - 900_000;
const steps = ledgerStepsOf(UNIVERSE, btcSeries, assetSeries, {
  start_ms: startMs,
  end_ms: startMs + 288 * 900_000,
  steps: 288,
});
const times: number[] = steps.map((s) => s[0]!.t);
const timeIdx = new Map<number, number>(times.map((t, i) => [t, i]));

type Sched = Map<string, string>; // "t:ASSET" -> "b50" etc.

function evaluate(sched: Sched): { score: bigint; final: bigint; trades: number } {
  const engine = new LedgerEngine(UNIVERSE, steps);
  engine.run((_step: number, cd: LedgerCandle) => {
    const dec = sched.get(`${cd.t}:${cd.asset}`);
    if (dec === undefined) return '{"action":"hold"}';
    const pct = Number(dec.slice(1));
    return dec[0] === 'b' ? `{"action":"buy","pct":${pct}}` : `{"action":"sell","pct":${pct}}`;
  });
  const s = scoreOf(engine.curve, engine.trades);
  return { score: s.score, final: s.final, trades: s.trades };
}

const PCTS = [20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100];

function refine(input: Sched, passes: number): { sched: Sched; score: bigint } {
  let sched = new Map(input);
  let best = evaluate(sched);
  console.error(`start: score ${(Number(best.score) / 1e12).toFixed(6)} (${best.trades} trades)`);
  for (let pass = 0; pass < passes; pass++) {
    let improved = false;
    // 1) resize or drop each existing decision
    for (const key of [...sched.keys()]) {
      let curBest = sched.get(key)!;
      const side = curBest[0]!;
      for (const pct of PCTS) {
        const cand = `${side}${pct}`;
        if (cand === curBest) continue;
        sched.set(key, cand);
        const ev = evaluate(sched);
        if (ev.score > best.score) {
          best = ev;
          curBest = cand;
          improved = true;
        } else {
          sched.set(key, curBest);
        }
      }
      // drop it
      sched.delete(key);
      const evDrop = evaluate(sched);
      if (evDrop.score > best.score) {
        best = evDrop;
        improved = true;
      } else {
        sched.set(key, curBest);
      }
    }
    // 2) shift each decision one step earlier or later (same asset, same pct)
    for (const key of [...sched.keys()]) {
      const cur = sched.get(key);
      if (cur === undefined) continue;
      const [tStr, asset] = key.split(':') as [string, string];
      const k = timeIdx.get(Number(tStr))!;
      for (const dk of [-1, 1]) {
        const nk = k + dk;
        if (nk < 0 || nk > 286) continue;
        const nkey = `${times[nk]}:${asset}`;
        if (sched.has(nkey)) continue;
        sched.delete(key);
        sched.set(nkey, cur);
        const ev = evaluate(sched);
        if (ev.score > best.score) {
          best = ev;
          improved = true;
          break;
        }
        sched.delete(nkey);
        sched.set(key, cur);
      }
    }
    // 3) add a decision where there is none (coarse pcts only)
    for (let k = 0; k <= 286; k++) {
      for (const asset of UNIVERSE) {
        const key = `${times[k]}:${asset}`;
        if (sched.has(key)) continue;
        for (const cand of ['b100', 'b50', 's100', 's50']) {
          sched.set(key, cand);
          const ev = evaluate(sched);
          if (ev.score > best.score) {
            best = ev;
            improved = true;
            break;
          }
          sched.delete(key);
        }
      }
    }
    console.error(`pass ${pass}: score ${(Number(best.score) / 1e12).toFixed(6)} (${best.trades} trades, ${sched.size} decisions)`);
    if (!improved) break;
  }
  return { sched, score: best.score };
}

const file = process.argv[2]!;
const passes = Number(process.argv[3] ?? 3);
const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>;
const { sched, score } = refine(new Map(Object.entries(raw)), passes);
const finalEv = evaluate(sched);
console.error(
  `refined: score ${(Number(finalEv.score) / 1e12).toFixed(6)} BTC (${finalEv.score} pBTC), final ${(Number(finalEv.final) / 1e12).toFixed(6)} BTC, trades ${finalEv.trades}`,
);
if (finalEv.score !== score) console.error('note: final evaluation differs from tracked best (should not happen)');
console.log(JSON.stringify(Object.fromEntries(sched)));
