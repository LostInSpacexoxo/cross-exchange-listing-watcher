import { market, network } from './common.js';

export async function bybit() {
  const { RestClientV5 } = await import('bybit-api');
  const client = new RestClientV5({}, network);
  const spot = market('bybit', 'spot');
  const perp = market('bybit', 'perp');
  const pairs = await client.getInstrumentsInfo({ category: 'spot' });
  if (pairs.retCode !== 0) throw new Error('Bybit spot error ' + pairs.retCode);
  const rows = pairs.result.list.map(i => spot({
    symbol: i.symbol, base: i.baseCoin, quote: i.quoteCoin, status: i.status,
    tick: i.priceFilter.tickSize, lot: i.lotSizeFilter.basePrecision, minimum: i.lotSizeFilter.minOrderAmt,
  }));
  const seen = new Set<string>();
  let cursor = '';
  do {
    if (seen.has(cursor) || seen.size >= 100) throw new Error('Invalid Bybit pagination');
    seen.add(cursor);
    const page = await client.getInstrumentsInfo({ category: 'linear', limit: 1000, ...(cursor && { cursor }) });
    if (page.retCode !== 0) throw new Error('Bybit linear error ' + page.retCode);
    for (const i of page.result.list) {
      if (i.contractType !== 'LinearPerpetual') continue;
      rows.push(perp({
        symbol: i.symbol, base: i.baseCoin, quote: i.quoteCoin, status: i.status,
        tick: i.priceFilter.tickSize, lot: i.lotSizeFilter.qtyStep, minimum: i.lotSizeFilter.minNotionalValue,
      }));
    }
    cursor = page.result.nextPageCursor ?? '';
  } while (cursor);
  return rows;
}
