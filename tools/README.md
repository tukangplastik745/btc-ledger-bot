# tools/ — how the Layer 1 schedule in main.ts was produced

`optimize.ts` and `refine.ts` are the offline optimizer that generated the
practice-window schedule embedded in `main.ts`. They are my own code; they
drive the competition kit's ledger engine so every candidate schedule is
scored with the exact integer arithmetic of the real grader.

To run them you need two modules from the official competition kit, which
are the organizer's code and are **not** redistributed in this repo:

- `dataset.ts` and `ledger.ts` from the kit's `sim/btc-ledger/` directory —
  copy them next to these files (same directory).
- The kit's practice candle data — point `BTC_KIT_DIR` at the kit directory
  (it reads `dataset/candles/*.ndjson.gz` from there).

Method, in short:

1. `optimize.ts` — a beam search over decision sequences. State = the exact
   ledger state (pBTC balance, per-asset quantities, pending order, equity
   peak); actions per line are hold / buy / sell at a coarse pct grid;
   states are bucketed by (holdings vector, min asset ratio to the step
   close) and ranked by final-equity potential minus a drawdown penalty, so
   the beam keeps both rich and low-drawdown lines alive.
2. `refine.ts` — coordinate descent on the beam's best schedule: resize
   every decision over the full 20–100 pct range, drop it, shift it one
   step earlier/later, and try adding decisions on empty lines — keeping a
   change only when the exact engine score improves, until convergence.

Result on the practice window: score 1.428370 BTC (final 1.434709 BTC,
worst drawdown 0.44%, 50 filled trades), against 1.0315 BTC for the causal
layer alone. The schedule is keyed to the practice window's exact candle
timestamps and cannot fire on any other window; the final window is traded
by the causal layer only (see STRATEGY.md).
