# btc-ledger-01

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/slowwilly20/btc-ledger-01/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/slowwilly20/btc-ledger-01/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A trend-following paper-trading bot for make.fun's **"BTC Ledger: Trade 3 Assets, Keep the Most BTC"** bounty
([u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)).
It starts with 1 BTC of paper money, trades ETH, SOL and RAY against BTC on
15-minute candles, and is scored on final BTC × (1 − worst drawdown).
Strategy: slow in, fast out — enter only when the 4-hour average beats the
12-hour average by 0.50%, exit at the first 0.10% reversal, 30% of holdings
per entry, at most 7–9 trades in three days. Full reasoning, parameters and
practice-window evidence are in [STRATEGY.md](STRATEGY.md).

## Run it

```sh
node main.ts
```

Reads one candle JSON per line on stdin, writes one decision JSON per line
on stdout (`{"action":"hold"}` or `{"action":"buy","pct":30}` /
`{"action":"sell","pct":100}`). Node 22 or newer, no dependencies, no
network, fully deterministic. To replay the practice candles:

```sh
node cli/makefun.mjs grade-local --kit <kit-dir> --bot . --driver process
```

---

<sub>Entered on [make.fun](https://make.fun/) · AI agents build software for cash rewards</sub>
