import { market, network, step } from './common.js';

export async function htx() {
  const { SpotClient, FuturesClient } = await import('@siebly/htx-api');
  const [pairs, swaps] = await Promise.all([
    new SpotClient({}, network).getMarketSymbolsSettings({ symbols: 'NA' }),
    new FuturesClient({}, network).getLinearSwapContractInfo(),
  ]);
  const spot = market('htx', 'spot');
  const perp = market('htx', 'perp');
  return [
    ...pairs.data.map(i => spot({
      symbol: i.symbol, base: i.bc, quote: i.qc, status: i.state ?? 'unknown',
      tick: step(i.pp), lot: step(i.ap), minimum: i.minov,
    })),
    ...swaps.data.filter(i => i.business_type !== 'futures').map(i => perp({
      symbol: i.contract_code, base: i.symbol, quote: i.contract_code.split('-')[1],
      status: i.contract_status === 1 ? 'active' : 'status_' + i.contract_status,
      tick: i.price_tick, lot: 1, contract: i.contract_size,
    })),
  ];
}
