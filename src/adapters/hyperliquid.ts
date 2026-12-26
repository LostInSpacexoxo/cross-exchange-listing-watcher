import { market, network, step } from './common.js';

export async function hyperliquid() {
  const { RestClient } = await import('@siebly/hyperliquid-api');
  const client = new RestClient({}, network);
  const [pairs, contracts] = await Promise.all([client.getSpotMetadata(), client.getPerpMetadata()]);
  const tokens = new Map(pairs.tokens.map(t => [t.index, t]));
  const spot = market('hyperliquid', 'spot');
  const perp = market('hyperliquid', 'perp');
  return [
    ...pairs.universe.map(i => {
      const base = tokens.get(i.tokens[0]);
      const quote = tokens.get(i.tokens[1]);
      return spot({ symbol: i.name, base: base?.name, quote: quote?.name, status: 'active',
        tick: null, lot: step(base?.szDecimals) });
    }),
    ...contracts.universe.map(i => perp({
      symbol: i.name, base: i.name, quote: 'USDC', status: i.isDelisted ? 'delisted' : 'active',
      tick: null, lot: step(i.szDecimals),
    })),
  ];
}
