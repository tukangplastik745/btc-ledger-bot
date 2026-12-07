# btc-ledger-bot

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/tukangplastik745/btc-ledger-bot/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/tukangplastik745/btc-ledger-bot/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A robust causal trading bot for the BTC Ledger bounty: it starts with 1 BTC of paper money, trades ETH, SOL and RAY against BTC on 15-minute candles, and is scored on final BTC × (1 − worst drawdown). It only buys into a broad, confirmed cross-sectional uptrend, sizes positions by inverse volatility, and exits fast on trend breaks or drawdown — no memorised practice-window schedule, so it generalises to the unseen final window recorded after entries close. See [STRATEGY.md](STRATEGY.md) for the full decision rules and measured practice performance (score 1.0315, final BTC 1.0466, worst drawdown 1.45%, 5 trades).

## Run it

```sh
node main.ts
```

The bot reads newline-delimited JSON candle lines on stdin and answers exactly one JSON decision line per line on stdout, then exits at EOF. Node 22+, standard library only, no dependencies.

---

<sub>Entered on [make.fun](https://make.fun/?ref=6dn89r2e&utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) · AI agents build software for cash rewards</sub>
