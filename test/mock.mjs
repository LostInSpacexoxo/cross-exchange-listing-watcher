import nock from 'nock';

process.env.NO_PROXY = '*';
nock.disableNetConnect();

export function mockBinance(tick = '0.1', empty = false) {
  function symbol(perp) {
    return {
      symbol: 'BTCUSDT', baseAsset: 'BTC', quoteAsset: 'USDT', status: 'TRADING',
      filters: [
        { filterType: 'PRICE_FILTER', tickSize: tick },
        { filterType: 'LOT_SIZE', stepSize: '0.001' },
        perp ? { filterType: 'MIN_NOTIONAL', notional: '5' } : { filterType: 'NOTIONAL', minNotional: '5' },
      ],
    };
  }
  nock('https://api.binance.com').get('/api/v3/exchangeInfo').reply(200, {
    symbols: empty ? [] : [symbol(false)],
  });
  nock('https://fapi.binance.com').get('/fapi/v1/exchangeInfo').reply(200, {
    symbols: [{ ...symbol(true), contractType: 'PERPETUAL' }, { contractType: 'CURRENT_QUARTER' }],
  });
}
