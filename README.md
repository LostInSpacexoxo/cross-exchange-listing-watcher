# cross-exchange-listing-watcher

Install from GitHub with Node.js 20+ and npm, then list the supported catalogs offline.

```sh
npm install github:LostInSpacexoxo/cross-exchange-listing-watcher
npx listing-watcher exchanges
```

Or run it once without installing:

```sh
npx github:LostInSpacexoxo/cross-exchange-listing-watcher snapshot --exchanges gateio,htx,kraken --out before.json
```

The ESM library and CLI take keyless snapshots of public spot and perpetual instruments. Compare snapshots to find listings, removals, trading status transitions and changes in price ticks, order quantity steps, minimum notionals and contract sizes. No credentials, account access, orders or telemetry.

To run from a source checkout, use `npm install` and `node dist/cli.js --help`. The prepare script builds TypeScript for source and GitHub installs. Once version 0.1.0 is on the npm registry, the equivalent registry commands are

```sh
npm install cross-exchange-listing-watcher@0.1.0
npx --package=cross-exchange-listing-watcher@0.1.0 listing-watcher --help
```

## Capture and compare

```sh
npx listing-watcher snapshot --exchanges binance,kraken --out before.json
# Run again later with the same exchanges
npx listing-watcher snapshot --exchanges binance,kraken --out after.json
npx listing-watcher diff before.json after.json
npx listing-watcher diff before.json after.json --json
npx listing-watcher diff before.json after.json --ndjson --exit-on-change
```

Real output from a live keyless run on 30 Dec 2026 (13:24 UTC):

```text
$ npx listing-watcher snapshot --exchanges gateio,htx,kraken --out before.json
Saved 7409 instruments to before.json
$ npx listing-watcher watch --baseline before.json --exit-on-change
No changes
$ npx listing-watcher snapshot --dir catalogs
Saved 23362 instruments to catalogs/catalog-2026-12-30T13-24-35.731Z.json
```

Per-venue counts from the same day's live test (`RUN_LIVE_TESTS=1 npm run test:live`):

```text
binance 3776 spot 979 perp
bitget 3631 spot 982 perp
bybit 489 spot 901 perp
coinbase 905 spot 162 perp
gateio 2095 spot 1028 perp
htx 2216 spot 441 perp
hyperliquid 363 spot 235 perp
kraken 1441 spot 188 perp
kucoin 970 spot 730 perp
okx 1259 spot 571 perp
```

`diff` reads local files only. Here is actual CLI output from a controlled offline example, with a simulated tick change on one symbol. To reproduce it, generate the two example files in an empty directory with the package installed.

```sh
node --input-type=module <<'JS'
import { createSnapshot, saveSnapshot } from 'cross-exchange-listing-watcher';
const row = { exchange: 'binance', market: 'spot', symbol: 'BTCUSDT', base: 'BTC',
  quote: 'USDT', status: 'active', tickSize: '0.1', lotSize: '0.001', minNotional: '5', contractSize: null };
for (const [file, tickSize, day] of [['before.json','0.1','01'],['after.json','0.01','02']]) {
  const snapshot = createSnapshot([{ ...row, tickSize }], '2026-01-' + day + 'T00:00:00.000Z');
  await saveSnapshot(snapshot, { file });
}
JS
npx listing-watcher diff before.json after.json
```

```text
EXCHANGE  MARKET  SYMBOL   CHANGE    OLD  NEW   DELTA
binance   spot    BTCUSDT  tickSize  0.1  0.01  -90%
```

`npx listing-watcher diff before.json after.json --ndjson` emits

```json
{"timestamp":"2026-01-02T00:00:00.000Z","exchange":"binance","market":"spot","symbol":"BTCUSDT","type":"tickSize","old":"0.1","new":"0.01","changePct":-90}
```

## Watch from cron or CI

Each invocation polls once. Omit `--exchanges` to capture all ten venues on first use. Later polls inherit the baseline selection.

```sh
# Keep dated history for all venues
npx listing-watcher snapshot --dir catalogs
npx listing-watcher watch --state-dir catalogs --ndjson --save --exit-on-change

# Or initialize and maintain one file for a subset
npx listing-watcher watch --baseline state.json --exchanges gateio,okx --save
npx listing-watcher watch --baseline state.json --json --exit-on-change
npx listing-watcher watch --baseline state.json --save --ndjson
```

- Without `--save`, watch leaves state untouched and requires an existing baseline. With `--save`, a missing baseline is initialized without alerts. Subsequent successful runs save the new snapshot even when exiting with code 2.
- The default directory is `.listing-watcher`. Directory mode uses the latest UTC timestamp in filenames like `catalog-2026-01-02T00-00-00.000Z.json`. Use a separate directory per selection and schedule one writer at a time. Explicit file paths are replaced atomically.
- Exit 0 means success. Exit 2 means changes were found with `--exit-on-change`. Exit 1 means an error, including invalid checksums, mismatched exchanges, empty markets or a failed venue. A failed fetch never advances the baseline. Diagnostics go to stderr.
- The default table summarizes changes. `--json` emits one report with `from`, `to` and `changes`. `--ndjson` emits one JSON object per change and nothing for an unchanged catalog.

## Library

```js
import {
  captureSnapshot, saveSnapshot, loadSnapshot, diffSnapshots, formatDiff, watch,
} from 'cross-exchange-listing-watcher';

const snapshot = await captureSnapshot(['binance', 'bybit']);
const path = await saveSnapshot(snapshot, { dir: 'history' });
const previous = await loadSnapshot(path);
const current = await captureSnapshot(['binance', 'bybit']);
process.stdout.write(formatDiff(diffSnapshots(previous, current), 'ndjson'));

const { report, saved } = await watch({ stateDir: 'history', save: true });
console.log(report.changes.length, saved);
```

Use `fetchCatalog(ids)` for normalized rows, `createSnapshot(rows, timestamp?)` to construct a snapshot, and `serializeSnapshot` / `parseSnapshot` for JSON strings. The package exports TypeScript types including `Instrument`, `Snapshot`, `Change` and `DiffReport`.

### Data conventions

- Schema version 1 includes an ISO UTC timestamp, sorted venues with SDK names and market counts, sorted instruments and a lowercase SHA-256 checksum over compact canonical JSON excluding the checksum field. Verification detects accidental edits. Anyone able to replace a file can also recalculate its checksum.
- The identity is exchange, market (`spot` or `perp`) and native symbol. Base and quote are uppercase, with XBT mapped to BTC. Common trading states map to `active` and suspensions to `halt`. Other states retain specific labels. `listing` and `delisting` carry the instrument. A disappearance means the SDK catalog stopped returning that instrument, which can also happen because of regional restrictions or changes in venue coverage.
- `status`, `tickSize`, `lotSize`, `minNotional` and `contractSize` changes include `old` and `new`. Fixed quantities are decimal strings in venue units. Variable or unavailable rules are null. A lot is the quantity step, in contracts where applicable. Numeric changes include `changePct` equal to 100 × (new − old) / old, rounded to 12 significant digits, or null for missing values or a zero denominator.
- A poll reads each venue separately. These snapshots record what each public catalog returned during the poll. They cannot capture transitions that happen entirely between polls.

## Catalog sources

The watcher uses the Siebly SDKs for typed instrument methods, request construction, response parsing and the SDKs' built-in exchange attribution. It leaves all SDK broker, referral and channel settings intact. Only public metadata methods run. Use `npx listing-watcher exchanges --json` for machine-readable adapter details.

| Exchange ID | npm | GitHub | Coverage |
| --- | --- | --- | --- |
| gateio | [gateio-api](https://www.npmjs.com/package/gateio-api) | [Gate.io](https://github.com/sieblyio/gateio-api) | Spot and USDT perpetuals |
| kucoin | [kucoin-api](https://www.npmjs.com/package/kucoin-api) | [KuCoin](https://github.com/sieblyio/kucoin-api) | Spot and active perpetual contracts |
| coinbase | [coinbase-api](https://www.npmjs.com/package/coinbase-api) | [Coinbase](https://github.com/sieblyio/coinbase-api) | Advanced Trade public spot and Global perpetuals |
| hyperliquid | [@siebly/hyperliquid-api](https://www.npmjs.com/package/@siebly/hyperliquid-api) | [Hyperliquid](https://github.com/sieblyio/hyperliquid-api) | Spot and main perp universe, variable price tick |
| kraken | [@siebly/kraken-api](https://www.npmjs.com/package/@siebly/kraken-api) | [Kraken](https://github.com/sieblyio/kraken-api) | Spot and PF/PI perpetuals |
| htx | [@siebly/htx-api](https://www.npmjs.com/package/@siebly/htx-api) | [HTX](https://github.com/sieblyio/htx-api) | Spot and linear swaps |
| binance | [binance](https://www.npmjs.com/package/binance) | [Binance](https://github.com/sieblyio/binance) | Spot and USD-M perpetuals |
| bybit | [bybit-api](https://www.npmjs.com/package/bybit-api) | [Bybit](https://github.com/sieblyio/bybit-api) | V5 spot and paginated linear perpetuals |
| okx | [okx-api](https://www.npmjs.com/package/okx-api) | [OKX](https://github.com/sieblyio/okx-api) | SPOT and SWAP |
| bitget | [bitget-api](https://www.npmjs.com/package/bitget-api) | [Bitget](https://github.com/sieblyio/bitget-api) | V3 spot and USDT/USDC perpetuals |

The [Hyperliquid SDK](https://github.com/sieblyio/hyperliquid-api#readme) discloses the `SIEBLY` referral code and a 0.1% builder-fee approval limit for trading. Reading public metadata here does not place orders, set referrals or approve fees.

## Development

```sh
npm ci
npm run typecheck
npm run lint
npm run build
npm test
npm run verify:package
```

Offline tests intercept SDK traffic. Package verification packs, inspects and installs the tarball in a temporary directory, then checks the binary and ESM import. The separate `RUN_LIVE_TESTS=1 npm run test:live` command contacts all ten public venues and requires network access. Without opt-in it exits 1.

MIT licensed.
