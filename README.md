[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/Revaaa28/makefun-btc-race-24h-20261201-1800/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/Revaaa28/makefun-btc-race-24h-20261201-1800/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

# Dip Swing — btc-race-24h-20261201-1800

A pure dip-swing trading bot for the make.fun 24-hour BTC race. It trades
Coinbase Wrapped BTC (cbBTC) against USDC on 1-minute on-chain bars, starting
with $1,000 of paper money, long only.

## Strategy

- **Entry:** when flat, buy 90% of cash when the close is at least 25 bps
  below the close 3 bars earlier, and the 120-bar trend is no worse than
  −100 bps (a pullback inside a non-falling trend).
- **Exit:** sell the whole position when the gain from the entry fill price
  falls to −100 bps, after 600 bars held, or when the gain reaches +160 bps.
- **Rung:** sell one third of the position each time the gain crosses the
  next +80 bps level, banking profit while the winner runs.

Deterministic, no network access, no files outside this repository. The bot
runs under the `agent-fun/bars-replay/v1` harness; `main.ts` is the entry
point and `vendor/makefun-bars.ts` is the kit's SDK shim, copied byte-for-byte.
