import { collectPages, market, network, step } from './common.js';

export async function gateio() {
  const { RestClient } = await import('gateio-api');
  const client = new RestClient({}, network);
  const [pairs, contracts] = await Promise.all([
    client.getSpotCurrencyPairs(),
    collectPages((offset, limit) => client.getFuturesContracts({ settle: 'usdt', offset, limit }), i => i.name, 100),
  ]);
  const spot = market('gateio', 'spot');
  const perp = market('gateio', 'perp');
  return [
    ...pairs.map(i => spot({
      symbol: i.id, base: i.base, quote: i.quote,
      status: i.delisting_time ? 'delisting' : i.trade_status ?? 'unknown',
      tick: step(i.precision), lot: step(i.amount_precision), minimum: i.min_quote_amount,
    })),
    ...contracts.map(i => {
      const [base, quote] = (i.name ?? '').split('_');
      return perp({
        symbol: i.name, base, quote, status: i.in_delisting ? 'delisting' : i.status || 'active',
        tick: i.order_price_round, lot: i.enable_decimal ? i.order_size_min : 1,
        contract: i.quanto_multiplier,
      });
    }),
  ];
}
