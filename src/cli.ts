#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { captureSnapshot, diffSnapshots, exchangeIds, exchanges, formatDiff, loadSnapshot,
  saveSnapshot, selectExchanges, table, watch, type DiffReport } from './index.js';

const usage = `listing-watcher 0.1.0

  listing-watcher exchanges [--json]
  listing-watcher snapshot [--exchanges id,id] [--out file | --dir dir]
  listing-watcher diff before.json after.json [output options]
  listing-watcher watch [--exchanges id,id] [--baseline file | --state-dir dir] [--save] [output options]

Output options: [--json | --ndjson] [--exit-on-change]
Default output is a table. Exit codes: 0 success, 1 error, 2 change with --exit-on-change.
Default directory: .listing-watcher. Use watch --save to initialize or update a baseline.
Exchanges: ${exchangeIds.join(', ')}\n`;

const flags = {
  exchanges: { type: 'string' }, out: { type: 'string' }, dir: { type: 'string' },
  baseline: { type: 'string' }, 'state-dir': { type: 'string' }, save: { type: 'boolean' },
  json: { type: 'boolean' }, ndjson: { type: 'boolean' }, 'exit-on-change': { type: 'boolean' },
} as const;
const output = ['json', 'ndjson', 'exit-on-change'];
const allowed = new Map([
  ['exchanges', ['json']],
  ['snapshot', ['exchanges', 'out', 'dir']],
  ['watch', ['exchanges', 'baseline', 'state-dir', 'save', ...output]],
  ['diff', output],
]);

async function main([command, ...args]: string[]) {
  if (!command || command === '--help' || command === '-h' || args.includes('--help')) {
    process.stdout.write(usage);
    return;
  }
  const valid = allowed.get(command);
  if (!valid) throw new Error('Unknown command. See --help');
  const { values, positionals } = parseArgs({ options: flags, args, allowPositionals: true });
  for (const [option, value] of Object.entries(values)) {
    if (!valid.includes(option) || value === '') throw new Error('Invalid option --' + option);
  }
  if (positionals.length !== (command === 'diff' ? 2 : 0)) throw new Error('Invalid arguments. See --help');
  if (values.json && values.ndjson) throw new Error('Choose --json or --ndjson');
  if (values.out && values.dir) throw new Error('Choose --out or --dir');
  const ids = values.exchanges && selectExchanges(values.exchanges.split(',').map(s => s.trim().toLowerCase()));
  if (command === 'exchanges') {
    const list = exchangeIds.map(id => ({ id, markets: ['spot', 'perp'], ...exchanges[id] }));
    process.stdout.write(values.json ? JSON.stringify(list, null, 2) + '\n' : table([
      ['EXCHANGE', 'MARKETS', 'SDK', 'CATALOG'],
      ...list.map(i => [i.id, i.markets.join(','), i.sdk, i.detail]),
    ]));
    return;
  }
  if (command === 'snapshot') {
    const snapshot = await captureSnapshot(ids || undefined);
    const file = await saveSnapshot(snapshot, values.out ? { file: values.out } : { dir: values.dir ?? '.listing-watcher' });
    console.log(`Saved ${snapshot.instruments.length} instruments to ${file}`);
    return;
  }
  let report: DiffReport;
  if (command === 'diff') {
    const [before, after] = await Promise.all(positionals.map(loadSnapshot));
    report = diffSnapshots(before!, after!);
  } else {
    const result = await watch({
      ...(values.baseline && { baseline: values.baseline }),
      ...(values['state-dir'] && { stateDir: values['state-dir'] }),
      ...(ids && { exchanges: ids }), save: !!values.save,
    });
    if (result.initialized) console.error('Initialized baseline at ' + result.saved);
    report = result.report;
  }
  process.stdout.write(formatDiff(report, values.json ? 'json' : values.ndjson ? 'ndjson' : 'table'));
  if (values['exit-on-change'] && report.changes.length) process.exitCode = 2;
}

main(process.argv.slice(2)).catch((error: unknown) => {
  console.error('listing-watcher: ' + (error instanceof Error ? error.message : 'Unexpected error'));
  process.exitCode = 1;
});
