import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createSnapshot, serializeSnapshot, parseSnapshot, saveSnapshot, loadSnapshot,
  latestSnapshot, diffSnapshots, formatDiff,
} from '../dist/index.js';

const row = {
  exchange: 'binance', market: 'spot', symbol: 'BTCUSDT', base: 'BTC', quote: 'USDT',
  status: 'active', tickSize: '0.1', lotSize: '0.001', minNotional: '5', contractSize: null,
};
const perp = { ...row, market: 'perp', contractSize: '1' };
const time = '2026-01-01T00:00:00.000Z';
const snapshot = (...rows) => createSnapshot(rows, time);

test('canonical snapshots have reproducible order, checksum and venue metadata', () => {
  const s = snapshot(row, perp);
  const { checksum, ...payload } = s;
  assert.equal(checksum, createHash('sha256').update(JSON.stringify(payload)).digest('hex'));
  assert.deepEqual(s.venues, [{ exchange: 'binance', sdk: 'binance', spot: 1, perp: 1 }]);
  assert.equal(serializeSnapshot(s), serializeSnapshot(snapshot(perp, { ...row, tickSize: '0.1000' })));
  assert.deepEqual(parseSnapshot(serializeSnapshot(s)), s);
  assert.throws(() => snapshot(row, row), /duplicate/i);
  assert.throws(() => snapshot({ ...row, tickSize: 'Infinity' }));
  assert.throws(() => snapshot({ ...row, lotSize: '-1' }));
  assert.throws(() => snapshot({ ...row, base: '' }));
  assert.throws(() => createSnapshot([row], 'invalid'));
});

test('rejects tampering, unsupported schemas and invalid metadata', () => {
  const s = snapshot(row);
  for (const patch of [{ schemaVersion: 2 }, { venues: [] }, { checksum: '0'.repeat(64) },
    { timestamp: time.replace('01T', '02T') }, { extra: true }]) {
    assert.throws(() => parseSnapshot(JSON.stringify({ ...s, ...patch })));
  }
  s.instruments[0].status = 'halt';
  assert.throws(() => serializeSnapshot(s), /checksum/i);
  assert.throws(() => diffSnapshots(s, snapshot(row)), /checksum/i);
});

test('nested directory storage and latest snapshot', async t => {
  const tmp = await mkdtemp(join(tmpdir(), 'catalog-'));
  t.after(() => rm(tmp, { recursive: true }));
  const dir = join(tmp, 'state');
  assert.equal(await latestSnapshot(dir), undefined);
  const newer = createSnapshot([row], '2026-02-01T00:00:00.000Z');
  const file = await saveSnapshot(newer, { dir });
  await saveSnapshot(snapshot(perp), { dir });
  assert.equal(await latestSnapshot(dir), file);
  assert.equal(await readFile(file, 'utf8'), serializeSnapshot(newer));
  assert.deepEqual(await loadSnapshot(file), newer);
});

test('identity includes venue, market and native symbol', () => {
  const other = { ...row, exchange: 'bybit' };
  const old = snapshot(row, perp, other);
  const next = snapshot(perp, other, { ...row, symbol: 'ETHUSDT', base: 'ETH' });
  assert.deepEqual(diffSnapshots(old, next).changes.map(c => [c.type, c.symbol]),
    [['delisting', 'BTCUSDT'], ['listing', 'ETHUSDT']]);
  assert.throws(() => diffSnapshots(old, snapshot(row)), /exchange/i);
});

test('status changes and exact decimal rule changes produce one NDJSON record each', () => {
  const before = snapshot(perp);
  const after = snapshot({ ...perp, status: 'halt', tickSize: '0.01', lotSize: '0.003',
    minNotional: null, contractSize: '1.5' });
  const result = diffSnapshots(before, after);
  const events = formatDiff(result, 'ndjson').trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(events, result.changes);
  assert.deepEqual(events.map(c => [c.type, c.old, c.new, c.changePct]), [
    ['status', 'active', 'halt', undefined], ['tickSize', '0.1', '0.01', -90],
    ['lotSize', '0.001', '0.003', 200], ['minNotional', '5', null, null],
    ['contractSize', '1', '1.5', 50],
  ]);
  assert.deepEqual(JSON.parse(formatDiff(result, 'json')), result);
  assert.match(formatDiff(result, 'table'), /-90%/);
  assert.equal(formatDiff(diffSnapshots(before, before), 'ndjson'), '');
  const zero = snapshot({ ...perp, minNotional: '0' });
  assert.equal(diffSnapshots(zero, before).changes[0].changePct, null);
});
