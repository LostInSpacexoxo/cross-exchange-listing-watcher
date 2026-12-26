# Instrument catalog watcher 0.1.0

## Goal

Provide a Node 20+ ESM library and CLI for keyless instrument monitoring on Gate.io, KuCoin, Coinbase, Hyperliquid, Kraken, HTX, Binance, Bybit, OKX and Bitget.

## Decisions

- Call the published SDKs directly with default attribution. Read only public spot and perpetual metadata. Keep native symbols and normalize assets and status. Use decimal strings for fixed quantities and null for unavailable or variable rules.
- Sort and validate versioned snapshots, checksum their canonical payload with SHA-256, and write atomically. Reject incomplete fetches and mismatched watch scopes to avoid spurious delistings.
- Identify instruments by exchange, market and symbol. Report additions, removals, status and individual rule changes. Provide JSON, NDJSON and table output, with a distinct change exit code.
- Run watch once per invocation. Saving is explicit, including first-run initialization.

## Acceptance criteria

All ten adapters produce normalized catalogs through their real SDKs. Snapshot, diff, watch and exchanges work through the installed CLI and corresponding library APIs. Offline comparisons verify integrity. Package contains distributable files and documentation only.

## Test plan

Exercise normalization, SDK requests and attribution using intercepted traffic. Test deterministic snapshots, integrity failures, changes, output formats, CLI behavior and state handling offline. Run static checks, build and test an isolated tarball installation. Verify the live test refuses to run without explicit opt-in. Do not contact production exchanges during development.
