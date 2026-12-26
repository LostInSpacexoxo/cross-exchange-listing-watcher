import { market, network } from './common.js';

export async function binance() {
  const { MainClient, USDMClient } = await import('binance');
  const [pairs, contracts] = await Promise.all([
    new MainClient({}, network).getExchangeInfo(), new USDMClient({}, network).getExchangeInfo(),
  ]);
  const spot = market('binance', 'spot');
  const perp = market('binance', 'perp');
  return [
    ...pairs.symbols.map(i => spot({
      symbol: i.symbol, base: i.baseAsset, quote: i.quoteAsset, status: i.status,
      tick: i.filters.find(f => f.filterType === 'PRICE_FILTER')?.tickSize,
      lot: i.filters.find(f => f.filterType === 'LOT_SIZE')?.stepSize,
      minimum: i.filters.find(f => f.filterType === 'NOTIONAL' || f.filterType === 'MIN_NOTIONAL')?.minNotional,
    })),
    ...contracts.symbols.filter(i => i.contractType.endsWith('PERPETUAL')).map(i => perp({
      symbol: i.symbol, base: i.baseAsset, quote: i.quoteAsset, status: i.status,
      tick: i.filters.find(f => f.filterType === 'PRICE_FILTER')?.tickSize,
      lot: i.filters.find(f => f.filterType === 'LOT_SIZE')?.stepSize,
      minimum: i.filters.find(f => f.filterType === 'MIN_NOTIONAL')?.notional,
    })),
  ];
}
