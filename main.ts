// Dip Swing — a pure dip-swing bot for the make.fun BTC 24h race (harness bars-replay/v1).
//
// Idea: buy pullbacks in a flat-to-rising tape and let the winners run to a rung
// or a full exit, while cutting losers early. One asset (cbBTC/USDC), long only,
// $1,000 of paper money, fills at the next bar's open.
//
// Rules (all in basis points):
//   - Entry, when flat: the close is at least 25 bps below the close 3 bars
//     earlier, and the 120-bar trend is no worse than -100 bps. Buy 90% of cash.
//   - While holding: exit the WHOLE position when the gain from the entry fill
//     price is <= -100 bps, or the position has been held >= 600 bars, or the
//     gain is >= +160 bps.
//   - Rung: sell one third of the held quantity each time the gain crosses the
//     next +80 bps level (+80, then +160 would be the full exit, so in practice
//     one rung fires at +80 unless the full-exit rule takes the rest first).
//   - Deterministic: no clock, no environment, no randomness. Max slippage 300 bps.
//
// How one episode plays out, in plain words:
//   1. Wait flat. The bot only acts on a pullback: the latest close has fallen
//      at least 25 bps versus the close 3 bars before it. That is the dip entry.
//   2. Trend brake: even on a dip, stay out if the last 120 bars are down more
//      than 100 bps overall — a falling market's dips are knives, not bargains.
//      When both checks pass, commit 90% of the cash in one buy.
//   3. While holding, gains and losses are measured from the entry fill price.
//      Three exits can close the whole position: a -100 bps stop (the dip kept
//      falling — cut it), a 600-bar time stop (the bounce never came — move
//      on), and a +160 bps take-profit (the bounce is complete — bank it).
//   4. Before the take-profit, one partial exit trims risk: at +80 bps the bot
//      sells one third of the position (the rung), so a winner that later
//      fades still leaves profit behind. The remaining two thirds ride on to
//      whichever exit fires first.

import { runBars, type Batch, type BarsState, type OrderInput } from './vendor/makefun-bars.ts';

const MAX_SLIPPAGE_BPS = 300;
const DIP_BPS = 25n;
const SIZE_NUM = 9n;
const SIZE_DEN = 10n;
const RUNG_BPS = 80n;
const RUNG_DEN = 3n;
const TP_FULL_BPS = 160n;
const STOP_BPS = -100n;
const TIME_STOP = 600;
const TREND_BARS = 120;
const TREND_MIN_BPS = -100n;

const closes: bigint[] = [];
let entryPrice: bigint | null = null;
let entryBar = -1;
let rungsHit = 0;

// Fold this batch's fills into the episode state. A buy fill opens (or re-opens)
// the episode at its fill price; a sell fill that empties the position closes it.
function recordFills(state: BarsState, batch: Batch, symbol: string, barIndex: number): void {
  for (const fill of batch.fills) {
    if (fill.symbol !== symbol || fill.status !== 'filled') continue;
    if (fill.side === 'buy') {
      if (entryPrice === null) {
        entryPrice = BigInt(fill.price);
        entryBar = barIndex;
      }
    } else {
      const held = state.positions.get(symbol);
      if (held === undefined) {
        entryPrice = null;
        entryBar = -1;
        rungsHit = 0;
      }
    }
  }
}

await runBars({
  onBatch(state, batch) {
    const symbol = state.hello.symbols[0]?.symbol ?? 'CBBTC';
    const barIndex = Math.max(0, state.seq - state.warmupBars);
    recordFills(state, batch, symbol, barIndex);
    for (const bar of batch.bars) {
      if (bar.symbol === symbol) closes.push(BigInt(bar.c));
    }
    if (state.warmingUp) return [];
    const close = state.close(symbol);
    if (close === null) return [];
    const held = state.positions.get(symbol);
    const minBuy = BigInt(state.hello.fees.min_notional_quote_units);

    if (held !== undefined) {
      if (entryPrice === null || entryBar < 0) return [];
      const gainBps = ((close - entryPrice) * 10_000n) / entryPrice;
      const heldBars = barIndex - entryBar;
      if (gainBps <= STOP_BPS || heldBars >= TIME_STOP || gainBps >= TP_FULL_BPS) {
        return [{ side: 'sell', symbol, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      const nextLevel = RUNG_BPS * BigInt(rungsHit + 1);
      if (RUNG_BPS > 0n && gainBps >= nextLevel && gainBps < TP_FULL_BPS) {
        let qty = held.qty / RUNG_DEN;
        if (qty <= 0n) qty = held.qty;
        const worth = state.value(symbol, qty, close);
        if (qty < held.qty && worth < minBuy) qty = held.qty;
        rungsHit += 1;
        return [{ side: 'sell', symbol, qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      return [];
    }

    entryPrice = null;
    entryBar = -1;
    rungsHit = 0;
    if (closes.length <= 3) return [];
    const now = closes[closes.length - 1]!;
    const before = closes[closes.length - 4]!;
    if (before <= 0n) return [];
    if ((before - now) * 10_000n < DIP_BPS * before) return [];
    if (closes.length > TREND_BARS) {
      const past = closes[closes.length - TREND_BARS - 1]!;
      if (past > 0n && (now - past) * 10_000n < TREND_MIN_BPS * past) return [];
    }
    const cash = state.cash;
    if (cash < minBuy) return [];
    let spend = (cash * SIZE_NUM) / SIZE_DEN;
    if (spend < minBuy) spend = minBuy;
    if (spend > cash) spend = cash;
    const room = state.weightRoom(symbol);
    if (room < minBuy) return [];
    if (spend > room) spend = room;
    return [{ side: 'buy', symbol, notional_quote_units: spend, max_slippage_bps: MAX_SLIPPAGE_BPS }];
  },
});
