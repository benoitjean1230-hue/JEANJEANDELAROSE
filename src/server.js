#!/usr/bin/env node
// Serveur MCP « claudeverstradingview » : donne à Claude des outils de graphiques.
// Lecture de cours gratuits et différés, indicateurs, stratégies et backtests. Aucun ordre n'est passé.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { getHistory, getQuote, RANGES, INTERVALS } from './data.js';
import { compute } from './indicators.js';
import { listStrategies, getStrategy, saveStrategy, backtest, STRATEGY_TYPES } from './strategies.js';

const server = new McpServer({ name: 'claudeverstradingview', version: '0.1.0' });

const json = (data) => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] });
const fail = (e) => ({ isError: true, content: [{ type: 'text', text: `Erreur : ${e.message}` }] });
const wrap = (fn) => async (args) => {
  try {
    return json(await fn(args));
  } catch (e) {
    return fail(e);
  }
};

const symbol = z.string().describe('Symbole, ex. AAPL, MSFT, ^GSPC, BTC-USD, MC.PA');
const range = z.enum(RANGES).default('1y').describe('Période');
const interval = z.enum(INTERVALS).default('1d').describe('Taille des bougies');
const indicatorSpec = z.object({
  name: z.enum(['sma', 'ema', 'rsi', 'macd', 'bollinger', 'atr']),
  period: z.number().int().min(2).max(500).optional(),
  fast: z.number().int().min(2).max(200).optional(),
  slow: z.number().int().min(2).max(400).optional(),
  signal: z.number().int().min(2).max(100).optional(),
  mult: z.number().min(0.5).max(5).optional(),
});
const strategyType = z.enum(Object.keys(STRATEGY_TYPES));

server.registerTool(
  'get_quote',
  { title: 'Dernier cours', description: 'Dernier cours de clôture, variation du jour. Données gratuites et différées.', inputSchema: { symbol } },
  wrap(({ symbol }) => getQuote(symbol)),
);

server.registerTool(
  'get_history',
  {
    title: 'Historique OHLCV',
    description: 'Bougies OHLCV (ouverture, haut, bas, clôture, volume). limit garde les N dernières.',
    inputSchema: { symbol, range, interval, limit: z.number().int().min(1).max(5000).optional() },
  },
  wrap(async ({ symbol, range, interval, limit }) => {
    const h = await getHistory(symbol, range, interval);
    return { ...h, bars: limit ? h.bars.slice(-limit) : h.bars };
  }),
);

server.registerTool(
  'compute_indicators',
  {
    title: 'Indicateurs techniques',
    description: 'Calcule SMA, EMA, RSI, MACD, Bollinger, ATR. Renvoie les dernières valeurs (last) et, si demandé, les séries des N dernières barres.',
    inputSchema: {
      symbol, range, interval,
      indicators: z.array(indicatorSpec).min(1).describe('ex. [{"name":"rsi","period":14},{"name":"macd"}]'),
      series: z.number().int().min(0).max(1000).default(0).describe('Nombre de barres de série à renvoyer (0 = seulement les dernières valeurs)'),
    },
  },
  wrap(async ({ symbol, range, interval, indicators, series }) => {
    const h = await getHistory(symbol, range, interval);
    const res = compute(h.bars, indicators);
    const lastBar = h.bars[h.bars.length - 1];
    const last = Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v[v.length - 1]]));
    const out = { symbol: h.symbol, source: h.source, date: lastBar.date, close: lastBar.close, last };
    if (series > 0) {
      out.series = h.bars.slice(-series).map((b, j) => {
        const i = h.bars.length - Math.min(series, h.bars.length) + j;
        return { date: b.date, close: b.close, ...Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v[i]])) };
      });
    }
    return out;
  }),
);

server.registerTool(
  'list_strategy_types',
  { title: 'Types de stratégies', description: 'Liste les types de stratégies disponibles et leurs paramètres.', inputSchema: {} },
  wrap(async () => STRATEGY_TYPES),
);

server.registerTool(
  'list_strategies',
  { title: 'Mes stratégies', description: 'Liste les stratégies enregistrées dans le dossier strategies/.', inputSchema: {} },
  wrap(() => listStrategies()),
);

server.registerTool(
  'get_strategy',
  { title: 'Lire une stratégie', description: 'Lit une stratégie enregistrée.', inputSchema: { name: z.string() } },
  wrap(({ name }) => getStrategy(name)),
);

server.registerTool(
  'save_strategy',
  {
    title: 'Enregistrer une stratégie',
    description: 'Crée ou remplace une stratégie (fichier JSON dans strategies/).',
    inputSchema: {
      name: z.string().describe('Nom de fichier : lettres, chiffres, _ et -'),
      type: strategyType,
      params: z.record(z.string(), z.union([z.number(), z.string()])).default({}),
      notes: z.string().default(''),
    },
  },
  wrap((args) => saveStrategy(args)),
);

server.registerTool(
  'backtest_strategy',
  {
    title: 'Backtest',
    description: 'Simule une stratégie (enregistrée via name, ou décrite via type + params) sur un symbole. Long uniquement, exécution à l\'ouverture suivante, frais en %.',
    inputSchema: {
      symbol, range, interval,
      name: z.string().optional().describe('Stratégie enregistrée'),
      type: strategyType.optional(),
      params: z.record(z.string(), z.union([z.number(), z.string()])).optional(),
      capital: z.number().positive().default(10000),
      feePct: z.number().min(0).max(5).default(0.1),
    },
  },
  wrap(async ({ symbol, range, interval, name, type, params, capital, feePct }) => {
    let t = type, p = params ?? {};
    if (name) {
      const s = await getStrategy(name);
      t = s.type; p = { ...s.params, ...(params ?? {}) };
    }
    if (!t) throw new Error('Donner name (stratégie enregistrée) ou type.');
    const h = await getHistory(symbol, range, interval);
    return { symbol: h.symbol, source: h.source, strategy: name ?? null, type: t, params: p, ...backtest(h.bars, t, p, { capital, feePct }) };
  }),
);

await server.connect(new StdioServerTransport());
