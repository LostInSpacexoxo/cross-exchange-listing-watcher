import { market, network } from './common.js';

export async function okx() {
  const { RestClient } = await import('okx-api');
  const client = new RestClient({}, network);
  const [pairs, swaps] = await Promise.all([
    client.getInstruments({ instType: 'SPOT' }), client.getInstruments({ instType: 'SWAP' }),
  ]);
  const spot = market('okx', 'spot');
  const perp = market('okx', 'perp');
  return [
    ...pairs.map(i => spot({
      symbol: i.instId, base: i.baseCcy, quote: i.quoteCcy, status: i.state,
      tick: i.tickSz, lot: i.lotSz,
    })),
    ...swaps.map(i => {
      const [base, quote] = (i.uly || i.instId).split('-');
      return perp({ symbol: i.instId, base, quote, status: i.state,
        tick: i.tickSz, lot: i.lotSz, contract: i.ctVal });
    }),
  ];
}
