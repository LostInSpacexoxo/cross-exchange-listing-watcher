import { mockBinance } from './mock.mjs';
mockBinance(process.env.MOCK_TICK, process.env.MOCK_EMPTY === '1');
