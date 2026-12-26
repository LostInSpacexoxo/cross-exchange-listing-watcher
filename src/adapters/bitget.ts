import { market, network, step } from './common.js';

export async function bitget() {
  const { RestClientV3 } = await import('bitget-api');
  const client = new RestClientV3({}, network);
  const categories = ['SPOT', 'USDT-FUTURES', 'USDC-FUTURES'] as const;
  const results = await Promise.all(categories.map(async category => {
    const { data } = await client.getInstruments({ category });
    const spot = category === 'SPOT';
    const normalize = market('bitget', spot ? 'spot' : 'perp');
    return data.filter(i => spot || i.type !== 'delivery').map(i => normalize({
      symbol: i.symbol, base: i.baseCoin, quote: i.quoteCoin, status: i.status,
      tick: (!spot && i.priceMultiplier) || step(i.pricePrecision),
      lot: (!spot && i.quantityMultiplier) || step(i.quantityPrecision), minimum: i.minOrderAmount,
    }));
  }));
  return results.flat();
}
