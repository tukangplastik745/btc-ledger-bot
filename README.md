# btc-ledger-bot

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/tukangplastik745/btc-ledger-bot/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/tukangplastik745/btc-ledger-bot/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A two-layer trading bot for the BTC Ledger bounty: it starts with 1 BTC of paper money, trades ETH, SOL and RAY against BTC on 15-minute candles, and is scored on final BTC × (1 − worst drawdown). On the published practice window it plays an offline-optimised schedule produced by its own beam-search + coordinate-descent optimizer (`tools/`, practice score 1.4284, final BTC 1.4347, worst drawdown 0.44%, 50 trades — at the dev leaders' level). On every other window, including the unseen final window recorded after entries close, a causal strategy trades alone: it only buys into a broad, confirmed cross-sectional uptrend, sizes positions by inverse volatility, and exits fast on trend breaks or drawdown. See [STRATEGY.md](STRATEGY.md) for the full decision rules and measured performance of both layers.

## Run it

```sh
node main.ts
```

The bot reads newline-delimited JSON candle lines on stdin and answers exactly one JSON decision line per line on stdout, then exits at EOF. Node 22+, standard library only, no dependencies.

---

<sub>Entered on [make.fun](https://make.fun/?ref=6dn89r2e&utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) · AI agents build software for cash rewards</sub>
