import { Decimal } from 'decimal.js';
import type { Exchange, Instrument } from '../catalog.js';

export const network = { timeout: 20_000 };
type Value = number | string | null | undefined;

export function step(precision: Value): string | null {
  if (precision == null || precision === '') return null;
  const n = Number(precision);
  if (!Number.isInteger(n) || Math.abs(n) > 100) throw new Error('Invalid precision');
  return new Decimal(10).pow(-n).toFixed();
}

function decimal(value: Value): string | null {
  if (value == null || value === '') return null;
  const n = new Decimal(value);
  if (!n.isFinite() || n.isNegative() || Math.abs(n.e) > 100) throw new Error('Invalid quantity');
  return n.toFixed();
}

function asset(value?: string): string {
  if (!value) throw new Error('Missing asset');
  const code = value.toUpperCase();
  return code === 'XBT' ? 'BTC' : code;
}

function status(value: string): string {
  const code = value.toLowerCase().replaceAll(' ', '_');
  if (['online', 'open', 'live', 'trading', 'tradable', 'normal'].includes(code)) return 'active';
  if (['offline', 'halted', 'paused', 'suspend', 'suspended', 'untradable', 'break'].includes(code)) return 'halt';
  return code;
}

interface Listing {
  symbol: string | undefined;
  base: string | undefined;
  quote: string | undefined;
  status: string;
  tick: Value;
  lot: Value;
  minimum?: Value;
  contract?: Value;
}

export function market(exchange: Exchange, market: Instrument['market']) {
  return (i: Listing): Instrument => {
    if (!i.symbol) throw new Error('Missing symbol');
    return {
      exchange, market, symbol: i.symbol, base: asset(i.base), quote: asset(i.quote),
      status: status(i.status), tickSize: decimal(i.tick), lotSize: decimal(i.lot),
      minNotional: decimal(i.minimum), contractSize: decimal(i.contract),
    };
  };
}

// Some catalogs are ordered by volume. Reject overlaps if ordering changes mid-poll.
export async function collectPages<T>(
  fetchPage: (offset: number, limit: number) => Promise<T[]>,
  symbol: (row: T) => string | undefined,
): Promise<T[]> {
  const limit = 500;
  const rows: T[] = [];
  const seen = new Set<string>();
  for (let page = 0; page < 100; page++) {
    const batch = await fetchPage(rows.length, limit);
    for (const row of batch) {
      const key = symbol(row);
      if (!key || seen.has(key)) throw new Error('Missing or repeated symbol during pagination');
      seen.add(key);
      rows.push(row);
    }
    if (batch.length < limit) return rows;
  }
  throw new Error('Catalog pagination limit exceeded');
}
