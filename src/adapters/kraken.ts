import { market, network, step } from './common.js';

export async function kraken() {
  const { SpotClient, DerivativesClient } = await import('@siebly/kraken-api');
  const [pairs, contracts] = await Promise.all([
    new SpotClient({}, network).getAssetPairs(), new DerivativesClient({}, network).getInstruments(),
  ]);
  const spot = market('kraken', 'spot');
  const perp = market('kraken', 'perp');
  return [
    ...Object.values(pairs.result).map(i => {
      const [base, quote] = i.wsname?.split('/') ?? [i.base, i.quote];
      return spot({
        symbol: i.altname, base, quote, status: i.status ?? 'unknown',
        tick: i.tick_size || step(i.pair_decimals), lot: step(i.lot_decimals), minimum: i.costmin,
      });
    }),
    ...contracts.instruments.filter(i => /^P[FI]_/i.test(i.symbol)).map(i => {
      const [base, quote] = (i.pair ?? '').split(':');
      return perp({
        symbol: i.symbol, base: i.base || base, quote: i.quote || quote,
        status: !i.tradeable ? 'halt' : i.postOnly ? 'post_only' : 'active',
        tick: i.tickSize, lot: step(i.contractValueTradePrecision), contract: i.contractSize,
      });
    }),
  ];
}
