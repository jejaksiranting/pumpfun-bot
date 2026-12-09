import type { Batch, Bot, BotState, OrderInput, Pubkey } from './vendor/agentfun-bot.ts';

const SOL = 1_000_000_000n;
const BUY_SIZE = 20_000_000n;
const MAX_EXPOSURE = 120_000_000n;

type Tick = { slot: number; price: number; buyer: string; buy: boolean; amount: bigint };
type Tape = { ticks: Tick[]; high: number; cooldown: number };
type Position = { entry: number; peak: bigint; since: number; pending: boolean };

function valueAt(mark: Batch['marks'][number] | undefined, tokens: bigint): bigint {
  if (!mark) return 0n;
  const vt = BigInt(mark.virtual_token_reserves);
  const vq = BigInt(mark.virtual_quote_reserves);
  const rq = BigInt(mark.real_quote_reserves);
  if (vt + tokens === 0n) return 0n;
  let gross = tokens * vq / (vt + tokens);
  if (gross > rq) gross = rq;
  return gross - gross * 125n / 10_000n;
}

export function createStrategy(): Bot {
  const tapes = new Map<Pubkey, Tape>();
  const positions = new Map<Pubkey, Position>();
  let peakEquity = 10n * SOL;
  let stopped = false;
  let entries = 0;

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const orders: OrderInput[] = [];
      const marks = new Map(batch.marks.map(m => [m.mint, m]));
      const busy = new Set([...state.pending.values()].map(p => p.order.mint));

      for (const fill of batch.fills) {
        const p = positions.get(fill.mint);
        if (!p) continue;
        if (fill.side === 'sell') {
          p.pending = false;
          if (!state.positions.has(fill.mint)) {
            positions.delete(fill.mint);
            const t = tapes.get(fill.mint);
            if (t) t.cooldown = batch.slot + 100;
          }
        } else if (fill.status !== 'filled') p.pending = false;
      }

      for (const e of batch.events) {
        if (e.event === 'CreateEvent') {
          tapes.set(e.mint, { ticks: [], high: 0, cooldown: 0 });
          continue;
        }
        if (e.event !== 'TradeEvent') continue;
        let t = tapes.get(e.mint);
        if (!t) { t = { ticks: [], high: 0, cooldown: 0 }; tapes.set(e.mint, t); }
        const q = BigInt(e.virtual_quote_reserves), tok = BigInt(e.virtual_token_reserves);
        const price = tok > 0n ? Number(q) / Number(tok) : 0;
        t.ticks.push({ slot: batch.slot, price, buyer: e.user, buy: e.is_buy, amount: BigInt(e.sol_amount) });
        while (t.ticks.length && batch.slot - t.ticks[0]!.slot > 40) t.ticks.shift();
        if (price > t.high) t.high = price;
      }

      const equity = state.cash + [...state.positions].reduce((n, [mint, h]) => n + valueAt(marks.get(mint), h.token_amount), 0n);
      if (equity > peakEquity) peakEquity = equity;
      if (equity * 100n < peakEquity * 82n) stopped = true;

      for (const [mint, h] of state.positions) {
        const p = positions.get(mint);
        if (!p || p.pending || busy.has(mint)) continue;
        const v = valueAt(marks.get(mint), h.token_amount);
        const ret = h.cost_lamports ? Number(v - h.cost_lamports) / Number(h.cost_lamports) : 0;
        const age = batch.slot - p.since;
        if (ret >= 0.28 || ret <= -0.14 || (p.peak > 0n && v * 100n < p.peak * 80n) || age > 480 || stopped) {
          orders.push({ side: 'sell', mint, token_amount: h.token_amount, max_slippage_bps: 10_000 });
          p.pending = true;
          busy.add(mint);
        } else if (v > p.peak) p.peak = v;
      }

      if (stopped || entries >= 50 || orders.length >= state.hello.caps.max_orders_per_batch) return orders;
      const heldCost = [...state.positions.values()].reduce((n, h) => n + h.cost_lamports, 0n);
      const open = state.committedPositionCount();
      if (open >= 5 || heldCost + BigInt(state.pending.size) * state.txFeeLamports() > MAX_EXPOSURE) return orders;

      const candidates: { mint: Pubkey; score: number; price: number }[] = [];
      for (const [mint, t] of tapes) {
        if (busy.has(mint) || state.positions.has(mint) || batch.slot < t.cooldown || t.ticks.length < 6) continue;
        const last = t.ticks[t.ticks.length - 1]!;
        const first = t.ticks[0]!;
        if (!last.buy || first.price <= 0) continue;
        const rise = last.price / first.price - 1;
        if (rise < 0.04 || rise > 0.65 || last.price < t.high * 0.88) continue;
        let buySol = 0n, sellSol = 0n, buys = 0;
        const buyers = new Set<string>();
        for (const x of t.ticks) {
          if (x.buy) { buySol += x.amount; buys++; buyers.add(x.buyer); }
          else sellSol += x.amount;
        }
        if (buys < 7 || buyers.size < 5 || buySol < 1_500_000_000n || buySol < sellSol * 3n) continue;
        const curve = state.curves.get(mint);
        if (!curve || curve.complete || curve.real_quote_reserves < 8n * SOL || curve.real_quote_reserves > 80n * SOL) continue;
        candidates.push({ mint, score: rise + Math.min(1, Number(buySol - sellSol) / 10_000_000_000) * 0.1, price: last.price });
      }
      candidates.sort((a, b) => b.score - a.score || a.mint.localeCompare(b.mint));
      for (const c of candidates) {
        if (orders.length >= state.hello.caps.max_orders_per_batch || state.committedPositionCount() >= 5) break;
        if (busy.has(c.mint)) continue;
        const cap = state.maxBuyLamports(c.mint) * 95n / 100n;
        const size = cap < BUY_SIZE ? cap : BUY_SIZE;
        if (size < 10_000_000n || state.freeCashLamports() < size + state.txFeeLamports()) continue;
        orders.push({ side: 'buy', mint: c.mint, quote_lamports: size, max_slippage_bps: 2_000 });
        positions.set(c.mint, { entry: c.price, peak: 0n, since: batch.slot, pending: false });
        entries++;
        busy.add(c.mint);
      }
      return orders;
    },
  };
}
