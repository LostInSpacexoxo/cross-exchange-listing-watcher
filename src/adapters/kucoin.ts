import { market, network } from './common.js';

export async function kucoin() {
  const { SpotClient, FuturesClient } = await import('kucoin-api');
  const [pairs, contracts] = await Promise.all([
    new SpotClient({}, network).getSymbols(), new FuturesClient({}, network).getSymbols(),
  ]);
  const spot = market('kucoin', 'spot');
  const perp = market('kucoin', 'perp');
  return [
    ...pairs.data.map(i => spot({
      symbol: i.symbol, base: i.baseCurrency, quote: i.quoteCurrency,
      status: i.enableTrading ? 'active' : 'halt',
      tick: i.priceIncrement, lot: i.baseIncrement, minimum: i.minFunds,
    })),
    ...contracts.data.filter(i => !i.expireDate).map(i => perp({
      symbol: i.symbol, base: i.baseCurrency, quote: i.quoteCurrency, status: i.status,
      tick: i.tickSize, lot: i.lotSize, contract: Math.abs(i.multiplier),
    })),
  ];
}
