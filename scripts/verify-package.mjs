import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = await mkdtemp(join(tmpdir(), 'listing-package-'));
const run = (command, args, cwd = dir) => execFileSync(command, args, { cwd, encoding: 'utf8' });
try {
  const [pack] = JSON.parse(run('npm', [
    'pack', '--json', '--ignore-scripts', '--pack-destination', dir,
  ], process.cwd()));
  const archive = join(dir, pack.filename);
  const files = run('tar', ['-tzf', archive]).trim().split('\n');
  for (const required of ['package.json', 'LICENSE', 'README.md', 'dist/index.js', 'dist/index.d.ts', 'dist/cli.js']) {
    assert.ok(files.includes('package/' + required), 'Missing ' + required);
  }
  for (const path of files) {
    assert.match(path, /^package\/(?:package\.json|LICENSE|README\.md|dist\/(?:adapters\/)?[a-z]+\.(?:js|d\.ts))$/);
    const text = run('tar', ['-xOzf', archive, path]);
    const unsafe = [
      /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /(?:gh[pousr]_|npm_)[a-zA-Z0-9]{30,}/,
      /(?:api[_-]?(?:secret|key)|password|authToken)["']?\s*[:=]\s*["'][^"']+/i,
      /(?:file:\/\/|\/(?:workspace|home|Users|tmp)\/|[A-Z]:\\Users\\)/,
    ];
    assert.ok(!text.includes(process.cwd()) && !unsafe.some(re => re.test(text)), 'Unsafe content in ' + path);
  }
  await writeFile(join(dir, 'package.json'), '{"private":true,"type":"module"}');
  run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', archive]);
  const help = run(join(dir, 'node_modules', '.bin', 'listing-watcher'), ['--help']);
  assert.match(help, /listing-watcher snapshot/);
  run(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { captureSnapshot, diffSnapshots, watch, exchangeIds } from 'cross-exchange-listing-watcher';
    assert.equal(exchangeIds.length, 10);
    for (const fn of [captureSnapshot, diffSnapshots, watch]) assert.equal(typeof fn, 'function');
  `]);
  console.log(`Verified ${pack.filename} (${files.length} files), installed CLI and ESM exports`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
