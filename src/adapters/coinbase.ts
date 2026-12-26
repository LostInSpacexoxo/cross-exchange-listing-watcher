import { collectPages, market, network } from './common.js';

export async function coinbase() {
  const { CBAdvancedTradeClient, CBAdvancedTradeGlobalClient } = await import('coinbase-api');
  const client = new CBAdvancedTradeClient({}, network);
  const [pairs, futures] = await Promise.all([
    collectPages(async (offset, limit) => {
      const page = await client.getPublicProducts({ product_type: 'SPOT', offset, limit });
      return page.products;
    }, i => i.product_id),
    new CBAdvancedTradeGlobalClient({}, network).getInstruments({ currency: 'any', kind: 'future' }),
  ]);
  const spot = market('coinbase', 'spot');
  const perp = market('coinbase', 'perp');
  return [
    ...pairs.filter(i => i.product_type === 'SPOT').map(i => spot({
      symbol: i.product_id, base: i.base_currency_id, quote: i.quote_currency_id,
      status: i.trading_disabled || i.is_disabled ? 'halt' : i.cancel_only ? 'cancel_only'
        : i.post_only ? 'post_only' : i.limit_only ? 'limit_only' : i.status,
      tick: i.price_increment || i.quote_increment, lot: i.base_increment, minimum: i.quote_min_size,
    })),
    ...futures.filter(i => i.settlement_period === 'perpetual').map(i => perp({
      symbol: i.instrument_name, base: i.base_currency, quote: i.quote_currency,
      status: i.is_active ? i.state ?? 'active' : 'halt',
      tick: i.tick_size, lot: i.qty_tick_size ?? i.lot_size, contract: i.contract_size,
    })),
  ];
}
