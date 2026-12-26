import { exchangeIds, latestSnapshot, loadSnapshot, saveSnapshot, type Destination, type Exchange } from './catalog.js';
import { captureSnapshot, selectExchanges } from './fetch.js';
import { diffSnapshots } from './diff.js';

export interface WatchOptions {
  baseline?: string;
  stateDir?: string;
  exchanges?: readonly Exchange[];
  save?: boolean;
}

/** One poll. An existing snapshot determines the default exchange selection. */
export async function watch(options: WatchOptions = {}) {
  if (options.baseline !== undefined && options.stateDir !== undefined) {
    throw new Error('Choose either a baseline or a state directory');
  }
  const destination: Destination = options.baseline === undefined
    ? { dir: options.stateDir ?? '.listing-watcher' } : { file: options.baseline };
  const path = destination.file ?? await latestSnapshot(destination.dir);
  const before = path ? await loadSnapshot(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT' || destination.file === undefined) throw error;
    return undefined;
  }) : undefined;
  if (!before && !options.save) throw new Error('Missing baseline. Use --save to initialize it.');
  const scope = before?.venues.map(v => v.exchange);
  const ids = selectExchanges(options.exchanges ?? scope ?? exchangeIds);
  if (scope && scope.join() !== ids.join()) throw new Error('Baseline exchange selection differs');
  const snapshot = await captureSnapshot(ids);
  const report = before ? diffSnapshots(before, snapshot)
    : { from: snapshot.timestamp, to: snapshot.timestamp, changes: [] };
  const saved = options.save ? await saveSnapshot(snapshot, destination) : undefined;
  return { snapshot, report, saved, initialized: !before };
}
