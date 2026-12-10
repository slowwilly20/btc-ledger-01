# STRATEGY.md — BTC Ledger bot

## Goal

Score = final BTC × (1 − worst drawdown). So the bot must do two things at
once: grow BTC, and never let equity sag far from its peak. A bot that gains
5% but draws down 5% scores about the same as holding; a bot that gains 4%
with a 2% drawdown beats it. Everything below is tuned to that product, not
to raw return.

## What it trades

The bot is universe-agnostic: it trades **every asset the harness sends
lines for**, one position per asset, and nothing else. It never hard-codes
asset names. The brief lists 14 assets against BTC, but the competition's
own setup records only four of them (BTC, ETH, SOL, RAY — see the kit's
`RULES.txt`: "make.fun does not record the other eleven"), and the final
replay sends lines only for ETH, SOL and RAY. A bot cannot trade an asset it
never receives a line for, so in this competition the traded assets are
ETH, SOL and RAY — handled generically, so the same code trades any asset
the harness sends.

## Signal — trend, slow in, fast out

Per asset, on BTC-quoted closes (the asset's price in BTC, so a rising line
means the asset beats BTC):

- **Fast SMA 16** candles (4 hours) vs **slow SMA 48** candles (12 hours).
- **Enter** when fast exceeds slow by more than **0.50%** (50 bp). The bar is
  deliberately high: in a choppy market most crossings are noise, and every
  trade costs 0.3% each way. Only a real trend earns an entry.
- **Exit** when fast falls below slow by more than **0.10%** (10 bp). The
  exit is deliberately quick: the score's drawdown factor punishes riding a
  reversal far more than it rewards squeezing the last of a trend.
- No signal until a full 48 closes exist (12 hours of warm-up). No
  stop-loss: the trend exit is the only way out, and position size (below)
  is the risk control.

The asymmetry (slow in, fast out) is the whole edge: enter late on strong
evidence, leave at the first sign the trend turned.

## Sizing and pacing

- Each entry buys **30% of total holdings** (BTC balance + all positions at
  latest close). With three assets the most ever invested is 90%; 10% of BTC
  always stays back as buffer.
- Exits sell **100%** of the position (pct 100 asks for all of holdings,
  which is at least the position, so the grader closes it whole).
- **Cooldown 8 steps** (2 hours) between orders on the same asset, and only
  one pending order per asset at a time, so fees stay small: the bot made
  7 trades in the whole 3-day practice window.
- The bot never issues an order the grader would reject: it checks the buy
  against its BTC balance less the spends of buys still waiting to fill.

## Internal ledger

The bot gets no balance information — only candle lines — so it keeps its
own ledger, mirroring the grader's rules exactly, all in BigInt (pBTC,
10^-12 BTC): pending orders fill at the asset's next open, the 0.3% fee is
applied on fills, and a gap in the line timestamps means the pending order
was rejected for no candle and is dropped, never filled late. Trend
comparisons are cross-multiplied BigInt sums, never floats. No randomness,
no clock, no environment: the same lines always give the same answers
(verified — the grader runs the bot twice and both runs agree).

## Evidence (practice window, 1–4 Dec 2026, 288 steps)

Measured with the kit's own `grade-local --driver process` (the same
grader the server runs), on the practice candles the kit ships:

| bot | score (BTC) | final BTC | worst drawdown | trades |
| --- | --- | --- | --- | --- |
| this bot | **1.0281** | 1.0467 | **1.78%** | 7 |
| kit momentum baseline | 0.6209 | 0.7880 | 21.20% | 440 |
| hold (never trades) | 1.0000 | 1.0000 | 0% | 0 (not prize-eligible) |

The momentum baseline shows what the score punishes: 440 trades, fee bleed
and riding every wiggle down 21%. This bot's 7 trades are the opposite bet.

Robustness, not peak-fitting: the parameters were swept over 60+
combinations and the neighbours of the pick all score 1.021–1.028, a flat
region, not a spike. As a second regime check the bot was replayed on the
practice data reversed (a sustained down market with the same volatility):
score 0.9679, final 0.9847, drawdown 1.71%, 8 trades — it loses little when
the market falls, because the fast exit cuts positions quickly. The picked
configuration had the best average across the up window and the reversed
down window of the finalists.

## Limits, stated plainly

- The final window (11–14 Dec) is unseen data; the practice window was a
  rising market for all three assets. If the final falls hard, the best
  this bot can do is stay mostly in BTC and lose little — the reversed
  replay above is the evidence for that.
- The bot enters at most 12 hours in (warm-up) and only on strong trends;
  in a flat final it may trade only a few times. It always trades at least
  once in both regimes tested, so it clears the 1-trade bar for prizes.
