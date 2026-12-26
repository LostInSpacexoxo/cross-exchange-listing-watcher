import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Decimal } from 'decimal.js';
import { z } from 'zod';

export const exchanges = {
  gateio: { sdk: 'gateio-api', detail: 'Currency pairs + USDT contracts' },
  kucoin: { sdk: 'kucoin-api', detail: 'Spot symbols + active perpetuals' },
  coinbase: { sdk: 'coinbase-api', detail: 'Advanced Trade products + Global perpetuals' },
  hyperliquid: { sdk: '@siebly/hyperliquid-api', detail: 'Spot metadata + main perp universe' },
  kraken: { sdk: '@siebly/kraken-api', detail: 'Asset pairs + PF/PI instruments' },
  htx: { sdk: '@siebly/htx-api', detail: 'Market symbol settings + linear swaps' },
  binance: { sdk: 'binance', detail: 'Spot + USD-M exchange info' },
  bybit: { sdk: 'bybit-api', detail: 'V5 spot + linear perpetuals' },
  okx: { sdk: 'okx-api', detail: 'Public SPOT + SWAP instruments' },
  bitget: { sdk: 'bitget-api', detail: 'V3 spot + USDT/USDC perpetuals' },
} as const;

export type Exchange = keyof typeof exchanges;
export const exchangeIds = Object.keys(exchanges) as Exchange[];
const exchange = z.enum(exchangeIds);
const name = z.string().min(1).max(200).regex(/^[^\s\p{Cc}]+$/u);
const quantity = z.string().max(120).regex(/^\d+(?:\.\d+)?$/).nullable();
const instrument = z.strictObject({
  exchange, market: z.enum(['spot', 'perp']), symbol: name, base: name, quote: name,
  status: name, tickSize: quantity, lotSize: quantity, minNotional: quantity, contractSize: quantity,
});
export type Instrument = z.infer<typeof instrument>;
const venue = z.strictObject({
  exchange, sdk: name, spot: z.int().nonnegative(), perp: z.int().nonnegative(),
});
const payload = z.strictObject({
  schemaVersion: z.literal(1), timestamp: z.iso.datetime({ precision: 3 }),
  venues: z.array(venue), instruments: z.array(instrument),
});
const schema = payload.extend({ checksum: z.hash('sha256') });
export type Snapshot = z.infer<typeof schema>;

export const rules = ['tickSize', 'lotSize', 'minNotional', 'contractSize'] as const;
export const identity = (i: Instrument) => [i.exchange, i.market, i.symbol].join('\0');

export function createSnapshot(rows: readonly Instrument[], timestamp = new Date().toISOString()): Snapshot {
  const data = payload.parse({ schemaVersion: 1, timestamp, venues: [], instruments: rows });
  const counts = new Map<Exchange, z.infer<typeof venue>>();
  data.instruments.sort((a, b) => identity(a) < identity(b) ? -1 : identity(a) > identity(b) ? 1 : 0);
  let previous: string | undefined;
  for (const row of data.instruments) {
    const key = identity(row);
    if (previous === key) throw new Error(`Duplicate instrument: ${row.exchange} ${row.market} ${row.symbol}`);
    previous = key;
    for (const field of rules) {
      if (row[field] !== null) row[field] = new Decimal(row[field]).toFixed();
    }
    const id = row.exchange;
    const count = counts.get(id) ?? { exchange: id, sdk: exchanges[id].sdk, spot: 0, perp: 0 };
    count[row.market]++;
    counts.set(id, count);
  }
  data.venues = [...counts.values()];
  return { ...data, checksum: createHash('sha256').update(JSON.stringify(data)).digest('hex') };
}

export function validateSnapshot(input: unknown): Snapshot {
  const parsed = schema.parse(input);
  const expected = createSnapshot(parsed.instruments, parsed.timestamp);
  if (parsed.checksum !== expected.checksum || JSON.stringify(parsed) !== JSON.stringify(expected)) {
    throw new Error('Invalid snapshot checksum, metadata or canonical order');
  }
  return expected;
}

export function parseSnapshot(text: string): Snapshot {
  return validateSnapshot(JSON.parse(text));
}

export function serializeSnapshot(snapshot: Snapshot): string {
  return JSON.stringify(validateSnapshot(snapshot), null, 2) + '\n';
}

export async function loadSnapshot(file: string): Promise<Snapshot> {
  return parseSnapshot(await readFile(file, 'utf8'));
}

export type Destination = { file: string; dir?: never } | { dir: string; file?: never };

export async function saveSnapshot(snapshot: Snapshot, destination: Destination): Promise<string> {
  const text = serializeSnapshot(snapshot);
  const stamp = snapshot.timestamp.replaceAll(':', '-');
  const file = destination.file ?? join(destination.dir, `catalog-${stamp}.json`);
  await mkdir(dirname(file), { recursive: true });
  const tmp = file + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(tmp, text, { flag: 'wx' });
    await rename(tmp, file);
  } finally {
    await rm(tmp, { force: true });
  }
  return file;
}

export async function latestSnapshot(dir: string): Promise<string | undefined> {
  try {
    const names = await readdir(dir);
    const latest = names.filter(n => /^catalog-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z\.json$/.test(n)).sort().at(-1);
    return latest && join(dir, latest);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}
