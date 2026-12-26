import { createSnapshot, exchangeIds, exchanges, type Exchange, type Instrument, type Snapshot } from './catalog.js';
import { binance } from './adapters/binance.js';
import { bitget } from './adapters/bitget.js';
import { bybit } from './adapters/bybit.js';
import { coinbase } from './adapters/coinbase.js';
import { gateio } from './adapters/gateio.js';
import { htx } from './adapters/htx.js';
import { hyperliquid } from './adapters/hyperliquid.js';
import { kraken } from './adapters/kraken.js';
import { kucoin } from './adapters/kucoin.js';
import { okx } from './adapters/okx.js';

const adapters = { binance, bitget, bybit, coinbase, gateio, htx, hyperliquid, kraken, kucoin, okx };

export function selectExchanges(ids: readonly string[]): Exchange[] {
  if (!ids.length) throw new Error('Select at least one exchange');
  return [...new Set(ids)].map(id => {
    if (!Object.hasOwn(exchanges, id)) throw new Error('Unknown exchange: ' + id);
    return id as Exchange;
  }).sort();
}

export async function captureSnapshot(ids: readonly Exchange[] = exchangeIds): Promise<Snapshot> {
  const groups = await Promise.all(selectExchanges(ids).map(async id => {
    try {
      const rows = await adapters[id]();
      for (const market of ['spot', 'perp']) {
        if (!rows.some(i => i.market === market)) throw new Error('Empty ' + market + ' catalog');
      }
      return rows;
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : 'SDK request failed';
      throw new Error(`${id}: ${detail}`, { cause });
    }
  }));
  return createSnapshot(groups.flat());
}

export async function fetchCatalog(ids?: readonly Exchange[]): Promise<Instrument[]> {
  return (await captureSnapshot(ids)).instruments;
}
