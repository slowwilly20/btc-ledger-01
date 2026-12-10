// BTC Ledger bot: trend-following ledger bot (agent-fun/btc-ledger/v1).
//
// Strategy (see STRATEGY.md): per asset, ride the trend of its BTC-quoted
// price. Fast SMA vs slow SMA on closes, with a dead zone between the enter
// and exit thresholds so chop does not whipsaw us; a cooldown between orders
// on the same asset so fees stay small; at most one position per asset, sized
// as a fixed percent of total holdings. No stop-loss, no leverage, no
// randomness: the same lines always give the same answers.
//
// The bot keeps its own ledger, mirroring the grader's exactly: BTC balance,
// positions, pending orders (they fill at the asset's next open), and the
// latest close per asset. All money math is BigInt (pBTC, 10^-12 BTC);
// the trend signal compares SMA sums by cross-multiplication, also BigInt,
// so no float ever touches a decision.

import * as readline from 'node:readline';

// ---- tunables (swept offline on the practice window; values below are the pick) ----
const FAST = 16; // fast SMA length, in 15-min candles (4h)
const SLOW = 48; // slow SMA length, in 15-min candles (12h)
const ENTER_BP = 50; // enter long when fast exceeds slow by this, in basis points
const EXIT_BP = 10; // exit when fast falls below slow by this, in basis points
const BUY_PCT = 30; // buy size, percent of total holdings
const COOLDOWN = 8; // steps (per asset) to wait after an order before the next one

const PBTC = 10n ** 12n;
const START_BTC = 10n ** 12n;
const STEP_MS = 15 * 60 * 1000;

interface Pending {
  side: 'buy' | 'sell';
  amount: bigint; // buy: spend in pBTC (sell: unused, a pct-100 sell always closes the whole position)
  step: number; // per-asset line index the order was decided on
}

interface AssetState {
  closes: bigint[]; // closes seen, oldest first
  qty: bigint; // position, 1e-12 units
  latestClose: bigint;
  lastLineT: number; // t of the last line seen for this asset
  lineIndex: number; // lines seen for this asset
  pending: Pending | null;
  lastOrderStep: number; // line index of the last order decided, -inf if none
  inPosition: boolean;
}

const assets = new Map<string, AssetState>();
let balance: bigint = START_BTC;

function stateFor(asset: string): AssetState {
  let s = assets.get(asset);
  if (!s) {
    s = {
      closes: [],
      qty: 0n,
      latestClose: 0n,
      lastLineT: -1,
      lineIndex: 0,
      pending: null,
      lastOrderStep: -1e9,
      inPosition: false,
    };
    assets.set(asset, s);
  }
  return s;
}

const valueOf = (qty: bigint, price: bigint): bigint => (qty * price) / PBTC;
const afterFee = (x: bigint): bigint => (x * 9970n) / 10000n;

/** Total holdings E: BTC balance plus every position at its latest close. */
function equity(): bigint {
  let e = balance;
  for (const s of assets.values()) {
    if (s.qty > 0n) e += valueOf(s.qty, s.latestClose);
  }
  return e;
}

/** Pending buy spends not yet filled (they still sit in the balance). */
function pendingBuySpend(): bigint {
  let s = 0n;
  for (const a of assets.values()) {
    if (a.pending && a.pending.side === 'buy') s += a.pending.amount;
  }
  return s;
}

/** Resolve this asset's pending order against the line just received.
 *  A pending order fills at this line's open — but only when this line is
 *  the very next step after the order; a gap in t means the order was
 *  rejected for no candle and is dropped. */
function resolvePending(s: AssetState, open: bigint, t: number): void {
  const p = s.pending;
  s.pending = null;
  if (!p) return;
  if (s.lastLineT !== -1 && t !== s.lastLineT + STEP_MS) return; // gap: rejected, never filled
  if (p.side === 'buy') {
    const q = (afterFee(p.amount) * PBTC) / open;
    if (q === 0n) return; // rejected at fill, takes no BTC
    balance -= p.amount;
    s.qty += q;
    s.inPosition = true;
  } else {
    // A pct-100 sell always closes the whole position: the grader asks for
    // all of E, which is at least the position, so the whole position goes.
    // Proceeds are the position's value at this open, less the 0.3% fee.
    const gross = valueOf(s.qty, open);
    balance += afterFee(gross);
    s.qty = 0n;
    s.inPosition = false;
  }
}

/** Trend ratio test with pure BigInt: is fast SMA beyond slow SMA by `bp` bps? */
function trendBeyond(s: AssetState, bp: number): boolean {
  // fast = sum of last FAST closes / FAST; slow = sum of last SLOW closes / SLOW
  const n = s.closes.length;
  if (n < SLOW) return false;
  let sumFast = 0n;
  for (let i = n - FAST; i < n; i++) sumFast += s.closes[i];
  let sumSlow = 0n;
  for (let i = n - SLOW; i < n; i++) sumSlow += s.closes[i];
  // sumFast/FAST > sumSlow/SLOW * (10000+bp)/10000
  // <=> sumFast * SLOW * 10000 > sumSlow * FAST * (10000+bp)
  const left = sumFast * BigInt(SLOW) * 10000n;
  const right = sumSlow * BigInt(FAST) * BigInt(10000 + bp);
  return left > right;
}

function trendBelow(s: AssetState, bp: number): boolean {
  const n = s.closes.length;
  if (n < SLOW) return false;
  let sumFast = 0n;
  for (let i = n - FAST; i < n; i++) sumFast += s.closes[i];
  let sumSlow = 0n;
  for (let i = n - SLOW; i < n; i++) sumSlow += s.closes[i];
  // sumFast/FAST < sumSlow/SLOW * (10000-bp)/10000
  const left = sumFast * BigInt(SLOW) * 10000n;
  const right = sumSlow * BigInt(FAST) * BigInt(10000 - bp);
  return left < right;
}

function decide(asset: string, open: bigint, close: bigint, t: number): string {
  const s = stateFor(asset);
  resolvePending(s, open, t);
  s.latestClose = close;
  s.closes.push(close);
  s.lastLineT = t;
  const step = s.lineIndex;
  s.lineIndex += 1;

  // No signal until a full slow window of closes exists.
  if (s.closes.length < SLOW) return '{"action":"hold"}';
  // One order per asset at a time, and a cooldown after it, so fees stay small.
  if (s.pending) return '{"action":"hold"}';
  if (step - s.lastOrderStep < COOLDOWN) return '{"action":"hold"}';

  if (s.inPosition) {
    if (trendBelow(s, EXIT_BP)) {
      // Sell everything: pct 100 asks for all of E, which is at least the
      // position, so the grader closes the whole position at the next open.
      // The position only closes when the order fills (see resolvePending).
      s.pending = { side: 'sell', amount: 0n, step };
      s.lastOrderStep = step;
      return '{"action":"sell","pct":100}';
    }
    return '{"action":"hold"}';
  }

  if (trendBeyond(s, ENTER_BP)) {
    const e = equity();
    const spend = (e * BigInt(BUY_PCT)) / 100n;
    // Never issue a buy the grader would reject: spend must fit the BTC
    // balance less the spends of buys still waiting to fill.
    if (spend > balance - pendingBuySpend()) return '{"action":"hold"}';
    s.pending = { side: 'buy', amount: spend, step };
    s.lastOrderStep = step;
    return `{"action":"buy","pct":${BUY_PCT}}`;
  }
  return '{"action":"hold"}';
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line: string) => {
  if (!line.trim()) return;
  let msg: { asset: string; t: number; open: string; close: string };
  try {
    msg = JSON.parse(line);
  } catch {
    process.stdout.write('{"action":"hold"}\n');
    return;
  }
  const out = decide(msg.asset, BigInt(msg.open), BigInt(msg.close), msg.t);
  process.stdout.write(out + '\n');
});
