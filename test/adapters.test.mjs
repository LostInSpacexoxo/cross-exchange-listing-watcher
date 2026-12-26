import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import nock from 'nock';
import { mockBinance } from './mock.mjs';
import { captureSnapshot, exchangeIds, fetchCatalog } from '../dist/index.js';

const sdkCalls = [
  ['gateio-api', 'RestClient', 'getSpotCurrencyPairs', 'getFuturesContracts'],
  ['kucoin-api', 'SpotClient', 'getSymbols'],
  ['kucoin-api', 'FuturesClient', 'getSymbols'],
  ['coinbase-api', 'CBAdvancedTradeClient', 'getPublicProducts'],
  ['coinbase-api', 'CBAdvancedTradeGlobalClient', 'getInstruments'],
  ['@siebly/hyperliquid-api', 'RestClient', 'getSpotMetadata', 'getPerpMetadata'],
  ['@siebly/kraken-api', 'SpotClient', 'getAssetPairs'],
  ['@siebly/kraken-api', 'DerivativesClient', 'getInstruments'],
  ['@siebly/htx-api', 'SpotClient', 'getMarketSymbolsSettings'],
  ['@siebly/htx-api', 'FuturesClient', 'getLinearSwapContractInfo'],
  ['binance', 'MainClient', 'getExchangeInfo'],
  ['binance', 'USDMClient', 'getExchangeInfo'],
  ['bybit-api', 'RestClientV5', 'getInstrumentsInfo'],
  ['okx-api', 'RestClient', 'getInstruments'],
  ['bitget-api', 'RestClientV3', 'getInstruments'],
];

function mockExchanges() {
  mockBinance();
  const gate = nock('https://api.gateio.ws').matchHeader('x-gate-channel-id', 'gateapinode');
  gate.get('/api/v4/spot/currency_pairs').reply(200, [{
    id: 'BTC_USDT', base: 'BTC', quote: 'USDT', trade_status: 'tradable',
    precision: 1, amount_precision: 3, min_quote_amount: '5',
  }]);
  gate.get('/api/v4/futures/usdt/contracts').query({ offset: 0, limit: 500 }).reply(200, [{
    name: 'BTC_USDT', in_delisting: true, order_price_round: '0.10', quanto_multiplier: '0.001',
  }]);

  const kucoin = { baseCurrency: 'XBT', quoteCurrency: 'USDT' };
  nock('https://api.kucoin.com').get('/api/v2/symbols').reply(200, {
    code: '200000', data: [{ ...kucoin, symbol: 'BTC-USDT', enableTrading: true,
      priceIncrement: '0.1', baseIncrement: '0.001', minFunds: '5' }],
  });
  nock('https://api-futures.kucoin.com').get('/api/v1/contracts/active').reply(200, {
    code: '200000', data: [{ ...kucoin, symbol: 'XBTUSDTM', status: 'Open',
      tickSize: 0.1, lotSize: 1, multiplier: 0.001 }, { expireDate: 123 }],
  });

  nock('https://api.coinbase.com').matchHeader('user-agent', /^cbnode\//)
    .get('/api/v3/brokerage/market/products').query({ product_type: 'SPOT', offset: 0, limit: 500 })
    .reply(200, { products: [{ product_type: 'SPOT', product_id: 'BTC-USD', base_currency_id: 'BTC', quote_currency_id: 'USD',
      status: 'online', price_increment: '0.1', base_increment: '0.001', quote_min_size: '5' },
      { product_type: 'FUTURE', product_id: 'ignored' }] });
  nock('https://drb.coinbase.com').matchHeader('user-agent', /^cbnode\//).post('/api/v2', {
    jsonrpc: '2.0', method: 'public/get_instruments', id: 1, params: { currency: 'any', kind: 'future' },
  }).reply(200, { jsonrpc: '2.0', id: 1, result: [
    { instrument_name: 'BTC_USDC-PERPETUAL', settlement_period: 'perpetual', base_currency: 'BTC',
      quote_currency: 'USDC', is_active: true, tick_size: 0.1, qty_tick_size: 0.001, contract_size: 0.001 },
    { settlement_period: 'week' },
  ] });

  const hl = nock('https://api.hyperliquid.xyz');
  hl.post('/info', { type: 'spotMeta' }).reply(200, {
    tokens: [{ index: 4, name: 'BTC', szDecimals: 3 }, { index: 0, name: 'USDC' }],
    universe: [{ name: '@1', tokens: [4, 0] }],
  });
  hl.post('/info', { type: 'meta' }).reply(200, {
    universe: [{ name: 'BTC', szDecimals: 3, isDelisted: true }],
  });

  nock('https://api.kraken.com').matchHeader('useragent', '@siebly/kraken-api')
    .get('/0/public/AssetPairs').reply(200, { error: [], result: {
      XXBTZUSD: { altname: 'XBTUSD', wsname: 'XBT/USD', tick_size: '0.1', lot_decimals: 3,
        status: 'online', costmin: '5' },
    } });
  nock('https://futures.kraken.com').matchHeader('useragent', '@siebly/kraken-api')
    .get('/derivatives/api/v3/instruments').reply(200, { result: 'success', instruments: [
      { symbol: 'PF_XBTUSD', pair: 'XBT:USD', tradeable: true, tickSize: 0.1,
        contractValueTradePrecision: 3, contractSize: 1 }, { symbol: 'FI_XBTUSD_260626' },
    ] });

  nock('https://api-aws.huobi.pro').get('/v1/settings/common/market-symbols?symbols=NA')
    .reply(200, { status: 'ok', data: [
      { symbol: 'btcusdt', bc: 'btc', qc: 'usdt', pp: 1, ap: 3, minov: 5, state: 'online' },
    ] });
  nock('https://api.hbdm.com').get('/linear-swap-api/v1/swap_contract_info')
    .reply(200, { status: 'ok', data: [
      { symbol: 'BTC', contract_code: 'BTC-USDT', contract_status: 1, price_tick: 0.1, contract_size: 0.001 },
    ] });

  const bybit = nock('https://api.bybit.com').matchHeader('x-referer', 'bybitapinode');
  const path = '/v5/market/instruments-info';
  const bybitRow = { symbol: 'BTCUSDT', baseCoin: 'BTC', quoteCoin: 'USDT', status: 'Trading',
    priceFilter: { tickSize: '0.1' } };
  bybit.get(path).query({ category: 'spot' }).reply(200, { retCode: 0, result: {
    list: [{ ...bybitRow, lotSizeFilter: { basePrecision: '0.001', minOrderAmt: '5' } }],
  } });
  bybit.get(path).query({ category: 'linear', limit: 1000 }).reply(200, {
    retCode: 0, result: { list: [{ contractType: 'LinearFutures' }], nextPageCursor: 'more' },
  });
  bybit.get(path).query({ category: 'linear', limit: 1000, cursor: 'more' }).reply(200, {
    retCode: 0, result: { list: [{ ...bybitRow, contractType: 'LinearPerpetual',
      lotSizeFilter: { qtyStep: '0.001', minNotionalValue: '5' } }] },
  });

  const okx = nock('https://www.okx.com');
  const ok = { state: 'live', tickSz: '0.1', lotSz: '0.001' };
  okx.get('/api/v5/public/instruments?instType=SPOT').reply(200, { code: '0', msg: '', data: [
    { ...ok, instId: 'BTC-USDT', baseCcy: 'BTC', quoteCcy: 'USDT' },
  ] });
  okx.get('/api/v5/public/instruments?instType=SWAP').reply(200, { code: '0', msg: '', data: [
    { ...ok, instId: 'BTC-USDT-SWAP', uly: 'BTC-USDT', ctVal: '0.01' },
  ] });

  const bitget = nock('https://api.bitget.com').matchHeader('x-channel-api-code', 'hbnni');
  for (const category of ['SPOT', 'USDT-FUTURES', 'USDC-FUTURES']) {
    const quoteCoin = category === 'USDC-FUTURES' ? 'USDC' : 'USDT';
    bitget.get('/api/v3/market/instruments').query({ category }).reply(200, {
      code: '00000', data: [{ symbol: 'BTC' + quoteCoin, baseCoin: 'BTC', quoteCoin,
        status: 'online', pricePrecision: '1', quantityPrecision: '3', minOrderAmount: '5',
        ...(category !== 'SPOT' && { priceMultiplier: '0.1', quantityMultiplier: '0.002', type: 'perpetual' }),
      }],
    });
  }
}

// Exercise only the SDK's in-memory request builder. No private endpoint is called.
async function checkPartner(client, stock) {
  const values = { apiKey: randomUUID(), apiSecret: randomUUID(), apiPassphrase: randomUUID(),
    getSignTimestampMs: () => 1000 };
  async function headers(source) {
    const local = Object.assign(Object.create(source), values);
    const request = await local.buildRequest('GET', 'fixture', 'https://example.invalid/', {}, false);
    return request.headers;
  }
  const actual = await headers(client);
  const expected = await headers(stock);
  for (const name of ['KC-API-PARTNER', 'KC-API-PARTNER-SIGN']) {
    assert.ok(actual[name]);
    assert.equal(actual[name], expected[name]);
  }
}

test('ten real SDKs preserve default attribution and normalize public catalogs', async t => {
  const spies = [];
  for (const [pkg, name, ...methods] of sdkCalls) {
    const Client = (await import(pkg))[name];
    for (const method of methods) spies.push({ pkg, Client, spy: t.mock.method(Client.prototype, method) });
  }
  mockExchanges();
  const snapshot = await captureSnapshot();
  assert.ok(nock.isDone(), nock.pendingMocks().join(', '));
  for (const { pkg, Client, spy } of spies) {
    assert.ok(spy.mock.callCount(), pkg);
    const client = spy.mock.calls[0].this;
    const stock = new Client();
    assert.deepEqual(client.globalRequestOptions.headers, stock.globalRequestOptions.headers);
    if (pkg === 'kucoin-api') await checkPartner(client, stock);
    if (pkg === '@siebly/hyperliquid-api') {
      const config = client.actionBuilder.partnerConfiguration();
      assert.equal(config.referralCode, 'SIEBLY');
      assert.deepEqual(config, stock.actionBuilder.partnerConfiguration());
    }
  }
  assert.equal(snapshot.venues.length, 10);
  assert.equal(snapshot.instruments.length, 21);
  for (const exchange of exchangeIds) {
    const rows = snapshot.instruments.filter(i => i.exchange === exchange);
    for (const i of rows) {
      assert.equal(i.base, 'BTC');
      assert.match(i.quote, /^USD[TC]?$/);
      assert.equal(i.tickSize, exchange === 'hyperliquid' ? null : '0.1');
      if (i.market === 'spot') {
        assert.equal(i.status, 'active');
        assert.equal(i.lotSize, '0.001');
        assert.equal(i.minNotional, ['hyperliquid', 'okx'].includes(exchange) ? null : '5');
      } else {
        assert.equal(i.status, ({ gateio: 'delisting', hyperliquid: 'delisted' })[exchange] ?? 'active');
        assert.equal(i.lotSize, ['kucoin', 'gateio', 'htx'].includes(exchange) ? '1'
          : exchange === 'bitget' ? '0.002' : '0.001');
        assert.equal(i.contractSize, ({ gateio: '0.001', kucoin: '0.001', coinbase: '0.001',
          kraken: '1', htx: '0.001', okx: '0.01' })[exchange] ?? null);
      }
    }
  }
});

test('rejects unknown exchanges, failed requests and empty markets', async () => {
  await assert.rejects(fetchCatalog(['bogus']), /Unknown exchange/);
  await assert.rejects(fetchCatalog([]), /at least one/);
  mockBinance('0.1', true);
  await assert.rejects(fetchCatalog(['binance']), /Empty spot/);
  nock('https://api.bybit.com').get('/v5/market/instruments-info?category=spot')
    .reply(200, { retCode: 10006 });
  await assert.rejects(fetchCatalog(['bybit']), /10006/);
});

test('Gate futures follows offsets, rejecting overlap rather than saving a partial catalog', async () => {
  const rows = Array.from({ length: 500 }, (_, n) => ({ name: 'X' + n + '_USDT', order_price_round: '1' }));
  for (const overlap of [false, true]) {
    const gate = nock('https://api.gateio.ws').matchHeader('x-gate-channel-id', 'gateapinode');
    gate.get('/api/v4/spot/currency_pairs').reply(200, [{ id: 'BTC_USDT', base: 'BTC', quote: 'USDT' }]);
    const path = '/api/v4/futures/usdt/contracts';
    gate.get(path).query({ offset: 0, limit: 500 }).reply(200, rows);
    gate.get(path).query({ offset: 500, limit: 500 }).reply(200, overlap ? [rows[0]] : [{ name: 'ETH_USDT' }]);
    if (overlap) await assert.rejects(fetchCatalog(['gateio']), /repeated symbol/);
    else assert.equal((await fetchCatalog(['gateio'])).length, 502);
    gate.done();
  }
});
