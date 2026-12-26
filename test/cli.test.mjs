import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSnapshot } from '../dist/index.js';

const path = relative => fileURLToPath(new URL(relative, import.meta.url));

async function setup(t) {
  const cwd = await mkdtemp(join(tmpdir(), 'watch-'));
  t.after(() => rm(cwd, { recursive: true }));
  function run(args, status = 0, env = {}) {
    const proc = spawnSync(process.execPath, [
      '--import', path('./preload.mjs'), path('../dist/cli.js'), ...args.split(' '),
    ], { cwd, encoding: 'utf8', env: { ...process.env, MOCK_TICK: '0.1', ...env }, timeout: 10000 });
    assert.equal(proc.status, status, proc.error?.message ?? proc.stderr);
    return proc;
  }
  return { cwd, run };
}

test('snapshot + offline diff table, NDJSON and JSON with change exit code', async t => {
  const { cwd, run } = await setup(t);
  run('snapshot --exchanges binance --out before.json');
  run('snapshot --exchanges binance --out after.json', 0, { MOCK_TICK: '0.01' });
  assert.equal((await loadSnapshot(join(cwd, 'before.json'))).instruments.length, 2);
  const args = 'diff before.json after.json';
  assert.match(run(args).stdout, /BTCUSDT\s+tickSize\s+0.1\s+0.01\s+-90%/);
  const report = JSON.parse(run(args + ' --json --exit-on-change', 2).stdout);
  assert.equal(report.changes.length, 2);
  assert.deepEqual(run(args + ' --ndjson').stdout.trim().split('\n').map(s => JSON.parse(s)), report.changes);
  assert.equal(run('diff before.json before.json --ndjson --exit-on-change').stdout, '');
  await writeFile(join(cwd, 'after.json'), '{}');
  assert.equal(run(args, 1).stdout, '');
});

test('watch initializes only with save, inherits scope, and protects baseline on errors', async t => {
  const { cwd, run } = await setup(t);
  const args = 'watch --baseline previous.json --ndjson';
  assert.match(run(args, 1).stderr, /baseline/i);
  assert.equal(run(args + ' --exchanges binance --save').stdout, '');
  const baseline = () => readFile(join(cwd, 'previous.json'), 'utf8');
  const original = await baseline();
  assert.match(run(args + ' --exit-on-change', 2, { MOCK_TICK: '1' }).stdout, /tickSize/);
  assert.match(run(args + ' --save', 1, { MOCK_EMPTY: '1' }).stderr, /Empty spot/);
  assert.match(run(args + ' --exchanges bybit --save', 1).stderr, /exchange/i);
  assert.equal(await baseline(), original);
  run(args + ' --save --exit-on-change', 2, { MOCK_TICK: '1' });
  assert.equal(run(args, 0, { MOCK_TICK: '1' }).stdout, '');
});

test('watch uses newest directory snapshot even alongside unrelated files', async t => {
  const { cwd, run } = await setup(t);
  run('snapshot --exchanges binance --dir data');
  await writeFile(join(cwd, 'data', 'other.json'), '{}');
  const args = 'watch --state-dir data --json --save';
  assert.equal(JSON.parse(run(args, 0, { MOCK_TICK: '1' }).stdout).changes.length, 2);
  assert.equal(JSON.parse(run(args, 0, { MOCK_TICK: '1' }).stdout).changes.length, 0);
  assert.equal((await readdir(join(cwd, 'data'))).length, 4);
});

test('exchange discovery, help and invalid flags work without requests', async t => {
  const { run } = await setup(t);
  assert.equal(JSON.parse(run('exchanges --json').stdout).length, 10);
  assert.match(run('--help').stdout, /watch/);
  for (const command of ['snapshot --dir d --out f', 'diff a b --json --ndjson',
    'diff a b --save', 'snapshot --exchanges bogus', 'watch --baseline x --state-dir d', 'other']) {
    assert.ok(run(command, 1).stderr);
  }
});
