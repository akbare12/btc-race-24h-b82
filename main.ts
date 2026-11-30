// Vol-Scaled True-Anchor Washout Sniper V70 — BTC race 24h (btc-race-24h-20261130-0200)
// L1 vol-scaled dip gate (k_vol 4.0) | L2 true-anchor LATCH arming (offset -85) | L3 trough+rebound trigger
// L4 staged entry ONE chunk/bar (3 x $293), SL +160 / TP +260 / trailing +130/80, client_id fill match
// L5 insurance micro-buy $1.50 at bar 1436. Deterministic: no clock/env/random; seed from hello only.
import { runBars } from './vendor/makefun-bars.ts';
const KV = 4.0, OFF = 85, TP = 260, SL = 160, CHUNK = 293_000_000n, STAGES = 3, TROUGH_MIN = 8, REB_MIN = 20, TRAIL_ARM = 130, TRAIL_GIVE = 80, COOL = 120, WIN0 = 60, WIN1 = 1350, INS_BAR = 1436, INS_AMT = 1_500_000n, CASH_MIN = 2_000_000n;
const closes: bigint[] = []; const rets: number[] = []; let open0: bigint | null = null, SYM = '';
let armed = false, trough = 0n, troughBar = -1, shots = 0, lastShotSeq = -10000, trades = 0;
let staging: { shot: number; next: number; sentSeq: number; tries: number; deadline: number; cid: string } | null = null;
let holding = false, peakGain = -1e9, curShot = 0;
const num = (b: bigint) => Number(b);
const smaN = (n: number) => { const a = closes.slice(-n); let s = 0; for (const c of a) s += num(c); return s / a.length; };
const maxN = (n: number) => { let m = 0; for (const c of closes.slice(-n)) m = Math.max(m, num(c)); return m; };
const retBps = (k: number) => { const L = closes.length; if (L <= k) return 0; const a = num(closes[L - 1]), b = num(closes[L - 1 - k]); return ((a - b) / b) * 10000; };
function gainBps(st: any): number { const h = st.positions.get(SYM); if (!h) return 0; const v = st.value(SYM, h.qty); return Number(((v - h.cost) * 10000n) / h.cost); }
function buy(cid: string, amt: bigint) { return [{ side: 'buy' as const, symbol: SYM, notional_quote_units: amt, max_slippage_bps: 30, client_id: cid }]; }
function sellAll(st: any, seq: number) { const h = st.positions.get(SYM); if (!h || h.qty <= 0n) return []; return [{ side: 'sell' as const, symbol: SYM, qty: h.qty, max_slippage_bps: 100, client_id: `x${seq}s${curShot}` }]; }
await runBars({
  onHello(st) { SYM = st.hello.symbols[0].symbol; },
  onBatch(st, batch) {
    const seq = st.seq, i = seq - st.warmupBars, bar = batch.bars.find((b: any) => b.symbol === SYM);
    if (!bar) return [];
    const c = BigInt(bar.c);
    if (open0 === null) open0 = BigInt(bar.o);
    if (closes.length) rets.push(Math.abs(((num(c) - num(closes[closes.length - 1])) / num(closes[closes.length - 1])) * 10000));
    closes.push(c);
    for (const f of batch.fills) { // match fills by explicit client_id, never decided_bar
      if (f.status === 'filled') { trades++; if (f.side === 'sell') { holding = false; armed = false; troughBar = -1; staging = null; peakGain = -1e9; lastShotSeq = seq; } else if (staging && f.client_id === staging.cid) { staging.next++; staging.sentSeq = -1; if (staging.next > STAGES) { staging = null; holding = true; armed = false; peakGain = gainBps(st); } } }
      else if (f.status === 'rejected' && staging && f.client_id === staging.cid) { staging.sentSeq = -1; staging.tries++; }
    }
    if (st.warmingUp) return [];
    // holding: check exits first; if no exit, fall through to staging (never return [] before it)
    if (holding) { const g = gainBps(st); if (g > peakGain) peakGain = g; if (g <= -SL || g >= TP || (peakGain >= TRAIL_ARM && g <= peakGain - TRAIL_GIVE)) return sellAll(st, seq); }
    if (staging) { // staged entry: exactly one chunk per bar, retry inside 10-bar window
      if (seq > staging.deadline) { staging = null; armed = false; lastShotSeq = seq; }
      else if (staging.sentSeq === -1) { const cid = `c${seq}s${staging.shot}g${staging.next}a${staging.tries + 1}`; staging.cid = cid; staging.sentSeq = seq; staging.tries++; return buy(cid, CHUNK); }
      return [];
    }
    if (armed) { // latch: trough keeps tracking new lows until the trigger fires
      if (c < trough) { trough = c; troughBar = seq; }
      if (seq - troughBar >= TROUGH_MIN && ((num(c) - num(trough)) / num(trough)) * 10000 >= REB_MIN && retBps(5) > 0 && retBps(30) >= -40) { shots++; curShot = shots; const cid = `c${seq}s${shots}g1a1`; staging = { shot: shots, next: 1, sentSeq: seq, tries: 1, deadline: seq + 10, cid }; return buy(cid, CHUNK); }
      return [];
    }
    if (!holding && shots < 2 && i >= WIN0 && i <= WIN1 && seq - lastShotSeq >= COOL) { // L2 arming (latch set here)
      const vol60 = (() => { const a = rets.slice(-120); let s = 0; for (const r of a) s += r * r; return Math.sqrt(s / Math.max(1, a.length)) * Math.sqrt(60); })();
      const dynDip = Math.max(130, KV * vol60), dropHi = (1 - num(c) / maxN(480)) * 10000, anchor = Math.min(num(open0!), smaN(360));
      if (dropHi >= dynDip && num(c) <= anchor * (1 - OFF / 10000)) { armed = true; trough = c; troughBar = seq; }
    }
    if (i === INS_BAR && trades === 0 && st.cash >= CASH_MIN && !holding) return buy('ins1436', INS_AMT); // L5 guardrail insurance
    return [];
  },
});
