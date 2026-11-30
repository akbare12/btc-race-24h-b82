# Vol-Scaled True-Anchor Washout Sniper V70 — BTC race 24h (btc-race-24h-20261130-0200)

A 5-layer BTC race bot for the 24h bars-replay race. It waits for a genuine washout
instead of scalping noise: a volatility-scaled dip gate (L1), a latched true-anchor
arming (L2), a trough-plus-rebound trigger (L3), a staged one-chunk-per-bar entry
(L4), and a guardrail insurance micro-buy (L5).

## Strategy

- **L1 — Vol-scaled dip gate.** `vol60 = RMS(last 120 abs returns) x sqrt(60)`;
  `dyn_dip = max(130 bps, k_vol x vol60)` with `k_vol = 4.0`. `drop_hi` measures the
  fall from the rolling 8h high (`max_close_480`).
- **L2 — True-anchor latch arming.** `anchor = min(open0, SMA360)`. Arming fires when
  `drop_hi >= dyn_dip` and price is at or below `anchor x (1 - 85/10000)`, in bars
  60-1350, max 2 shots, 120-bar cooldown. Once armed the setup stays alive and the
  trough keeps tracking new lows until the trigger fires; the latch resets only on a
  sell fill (no disarm-on-recovery).
- **L3 — Trough + rebound trigger.** Buy only when the trough is at least 8 bars old,
  rebound is at least +20 bps, the 5-bar return is positive and the 30-bar return is
  at least -40 bps.
- **L4 — Staged entry and exits.** Three stages of $293 per bar, one chunk per bar,
  counted from fills matched by explicit `client_id` (never `decided_bar`), retried
  inside a 10-bar window if rejected. Buy slippage 30 bps. Exits: hard stop at
  gain <= -160 bps, take-profit at gain >= +260 bps, trailing stop that arms at
  peak gain >= +130 bps and exits on an 80 bps giveback from the peak. While holding,
  exits are checked first; if there is no exit the staged-entry logic still runs.
  No re-entry while holding.
- **L5 — Guardrail insurance.** At bar 1436, if no trade has filled yet and cash is
  at least $2.00, a $1.50 micro-buy guarantees the >= 1 trade guardrail.

## Files

- `main.ts` — the strategy (Node, stdlib + the vendored bars SDK only).
- `vendor/makefun-bars.ts` — the kit's `agent-fun/bars-replay/v1` shim, copied byte-for-byte.
- `LICENSE` — MIT.

## Parameters (V70)

`k_vol 4.0`, anchor offset `-85 bps`, TP `+260`, SL `-160` (stored positive,
exit `gain <= -SL`), stages `3`, chunk `$293/bar`, trough `8`, rebound `+20`,
trailing `+130/80`, cooldown `120`, window `60-1350`, buy slippage `30 bps`.
