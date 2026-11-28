// Test manuel de bout en bout : lance le serveur via MCP et appelle chaque outil (réseau requis).
// Usage : node test/smoke.mjs
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = await mkdtemp(join(tmpdir(), 'cvt-'));
const client = new Client({ name: 'smoke', version: '0.0.0' });
await client.connect(new StdioClientTransport({ command: process.execPath, args: ['src/server.js'], env: { ...process.env, CVT_STRATEGIES_DIR: dir } }));
const { tools } = await client.listTools();
console.log('Outils :', tools.map((t) => t.name).join(', '));
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content[0].text;
  console.log(`\n== ${name}${r.isError ? ' (ERREUR)' : ''}\n${text.length > 700 ? text.slice(0, 700) + ' …' : text}`);
  return r;
};
await call('get_quote', { symbol: 'AAPL' });
await call('get_history', { symbol: 'MSFT', range: '1mo', limit: 2 });
await call('compute_indicators', { symbol: 'AAPL', indicators: [{ name: 'rsi' }, { name: 'macd' }, { name: 'bollinger' }, { name: 'sma', period: 50 }] });
await call('save_strategy', { name: 'croisement_20_50', type: 'sma_cross', params: { fast: 20, slow: 50 } });
await call('list_strategies');
const bt = await call('backtest_strategy', { symbol: 'SPY', range: '5y', name: 'croisement_20_50' });
await call('get_quote', { symbol: 'PAS_UN_SYMBOLE!' });
await client.close();
process.exit(bt.isError ? 1 : 0);
