import assert from 'node:assert/strict';
import { captureSnapshot, exchangeIds, parseSnapshot, serializeSnapshot } from '../dist/index.js';

if (process.env.RUN_LIVE_TESTS !== '1') {
  console.error('Live tests require RUN_LIVE_TESTS=1');
  process.exit(1);
}

const snapshot = await captureSnapshot();
assert.equal(snapshot.venues.length, 10);
assert.deepEqual(snapshot.venues.map(v => v.exchange), [...exchangeIds].sort());
for (const venue of snapshot.venues) {
  assert.ok(venue.spot > 0 && venue.perp > 0, venue.exchange);
  console.log(venue.exchange, venue.spot, 'spot', venue.perp, 'perp');
}
for (const i of snapshot.instruments) {
  assert.equal(i.base, i.base.toUpperCase());
  assert.equal(i.quote, i.quote.toUpperCase());
  assert.ok(i.symbol && i.status);
}
assert.deepEqual(parseSnapshot(serializeSnapshot(snapshot)), snapshot);
