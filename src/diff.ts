import { Decimal } from 'decimal.js';
import { identity, rules, validateSnapshot, type Instrument, type Snapshot } from './catalog.js';

type Key = Pick<Instrument, 'exchange' | 'market' | 'symbol'>;
export type Change = Key & { timestamp: string } & (
  | { type: 'listing' | 'delisting'; instrument: Instrument }
  | { type: 'status'; old: string; new: string }
  | { type: typeof rules[number]; old: string | null; new: string | null; changePct: number | null }
);
export interface DiffReport {
  from: string;
  to: string;
  changes: Change[];
}

function percent(old: string | null, next: string | null): number | null {
  if (old === null || next === null || old === '0') return null;
  return new Decimal(next).minus(old).div(old).times(100).toSignificantDigits(12).toNumber();
}

export function diffSnapshots(before: Snapshot, after: Snapshot): DiffReport {
  const a = validateSnapshot(before);
  const b = validateSnapshot(after);
  if (a.venues.map(v => v.exchange).join() !== b.venues.map(v => v.exchange).join()) {
    throw new Error('Snapshot exchange selections differ');
  }
  const old = new Map(a.instruments.map(i => [identity(i), i]));
  const next = new Map(b.instruments.map(i => [identity(i), i]));
  const changes: Change[] = [];
  for (const key of [...new Set([...old.keys(), ...next.keys()])].sort()) {
    const left = old.get(key);
    const right = next.get(key);
    const instrument = left ?? right!;
    const { exchange, market, symbol } = instrument;
    const common = { timestamp: b.timestamp, exchange, market, symbol };
    if (!left || !right) {
      changes.push({ ...common, type: left ? 'delisting' : 'listing', instrument });
      continue;
    }
    if (left.status !== right.status) {
      changes.push({ ...common, type: 'status', old: left.status, new: right.status });
    }
    for (const type of rules) {
      if (left[type] !== right[type]) {
        changes.push({ ...common, type, old: left[type], new: right[type], changePct: percent(left[type], right[type]) });
      }
    }
  }
  return { from: a.timestamp, to: b.timestamp, changes };
}

export function table(rows: string[][]): string {
  const widths = rows[0]!.map((_, i) => rows.reduce((w, row) => Math.max(w, row[i]!.length), 0));
  return rows.map(row => row.map((s, i) => s.padEnd(widths[i]!)).join('  ').trimEnd() + '\n').join('');
}

export type Format = 'json' | 'ndjson' | 'table';
export function formatDiff(report: DiffReport, format: Format = 'table'): string {
  if (format === 'json') return JSON.stringify(report, null, 2) + '\n';
  if (format === 'ndjson') return report.changes.map(c => JSON.stringify(c) + '\n').join('');
  if (!report.changes.length) return 'No changes\n';
  return table([
    ['EXCHANGE', 'MARKET', 'SYMBOL', 'CHANGE', 'OLD', 'NEW', 'DELTA'],
    ...report.changes.map(c => [
      c.exchange, c.market, c.symbol, c.type,
      'old' in c ? c.old ?? '-' : '-', 'new' in c ? c.new ?? '-' : '-',
      'changePct' in c && c.changePct !== null ? c.changePct + '%' : '-',
    ]),
  ]);
}
