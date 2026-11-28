// Stockage des stratégies (fichiers JSON dans strategies/) et backtest simple, long uniquement.
import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sma, ema, rsi } from './indicators.js';

const DIR = process.env.CVT_STRATEGIES_DIR || join(dirname(fileURLToPath(import.meta.url)), '..', 'strategies');

export const STRATEGY_TYPES = {
  sma_cross: 'Achat quand la moyenne rapide (fast) croise au-dessus de la lente (slow), vente au croisement inverse. Paramètres : fast, slow, ma ("sma" ou "ema").',
  rsi_reversion: 'Achat quand le RSI passe sous buy_below, vente quand il dépasse sell_above. Paramètres : period, buy_below, sell_above.',
  breakout: 'Achat quand la clôture dépasse le plus haut des lookback barres précédentes, vente sous le plus bas des exit_lookback barres. Paramètres : lookback, exit_lookback.',
};

function safeName(name) {
  if (!/^[A-Za-z0-9_\-]{1,64}$/.test(name)) throw new Error('Nom invalide : lettres, chiffres, _ et - uniquement (64 max).');
  return name;
}

export async function listStrategies() {
  await mkdir(DIR, { recursive: true });
  const files = (await readdir(DIR)).filter((f) => f.endsWith('.json'));
  return Promise.all(files.map(async (f) => JSON.parse(await readFile(join(DIR, f), 'utf8'))));
}

export async function getStrategy(name) {
  try {
    return JSON.parse(await readFile(join(DIR, `${safeName(name)}.json`), 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') throw new Error(`Stratégie introuvable : ${name}`);
    throw e;
  }
}

export async function saveStrategy({ name, type, params = {}, notes = '' }) {
  safeName(name);
  if (!STRATEGY_TYPES[type]) throw new Error(`Type inconnu : ${type}. Types : ${Object.keys(STRATEGY_TYPES).join(', ')}`);
  await mkdir(DIR, { recursive: true });
  const data = { name, type, params, notes, updatedAt: new Date().toISOString() };
  await writeFile(join(DIR, `${name}.json`), JSON.stringify(data, null, 2) + '\n', 'utf8');
  return data;
}

/** Renvoie un tableau de signaux : 1 = entrer, -1 = sortir, 0 = rien. */
function signals(bars, type, p) {
  const c = bars.map((b) => b.close);
  const sig = new Array(c.length).fill(0);
  if (type === 'sma_cross') {
    const fn = p.ma === 'ema' ? ema : sma;
    const f = fn(c, p.fast ?? 20), s = fn(c, p.slow ?? 50);
    for (let i = 1; i < c.length; i++) {
      if ([f[i], s[i], f[i - 1], s[i - 1]].some((v) => v == null)) continue;
      if (f[i - 1] <= s[i - 1] && f[i] > s[i]) sig[i] = 1;
      else if (f[i - 1] >= s[i - 1] && f[i] < s[i]) sig[i] = -1;
    }
  } else if (type === 'rsi_reversion') {
    const r = rsi(c, p.period ?? 14);
    for (let i = 0; i < c.length; i++) {
      if (r[i] == null) continue;
      if (r[i] < (p.buy_below ?? 30)) sig[i] = 1;
      else if (r[i] > (p.sell_above ?? 70)) sig[i] = -1;
    }
  } else if (type === 'breakout') {
    const lb = p.lookback ?? 20, xb = p.exit_lookback ?? 10;
    for (let i = Math.max(lb, xb); i < c.length; i++) {
      const hi = Math.max(...bars.slice(i - lb, i).map((b) => b.high));
      const lo = Math.min(...bars.slice(i - xb, i).map((b) => b.low));
      if (c[i] > hi) sig[i] = 1;
      else if (c[i] < lo) sig[i] = -1;
    }
  } else {
    throw new Error(`Type inconnu : ${type}`);
  }
  return sig;
}

/**
 * Backtest long uniquement : signal à la clôture d'une barre, exécution à l'ouverture de la suivante.
 * Tout le capital est investi à chaque entrée. Frais en pourcentage par transaction.
 */
export function backtest(bars, type, params = {}, { capital = 10000, feePct = 0.1 } = {}) {
  if (bars.length < 3) throw new Error('Pas assez de barres pour un backtest.');
  const sig = signals(bars, type, params);
  const fee = feePct / 100;
  let cash = capital, shares = 0, entry = null;
  const trades = [];
  const equity = [];
  let peak = capital, maxDD = 0;

  for (let i = 0; i < bars.length; i++) {
    if (i > 0) {
      const s = sig[i - 1];
      const px = bars[i].open;
      if (s === 1 && shares === 0) {
        shares = (cash * (1 - fee)) / px;
        entry = { date: bars[i].date, price: px, cost: cash };
        cash = 0;
      } else if (s === -1 && shares > 0) {
        cash = shares * px * (1 - fee);
        trades.push({ entryDate: entry.date, entryPrice: entry.price, exitDate: bars[i].date, exitPrice: px, returnPct: (cash / entry.cost - 1) * 100 });
        shares = 0; entry = null;
      }
    }
    const value = cash + shares * bars[i].close;
    equity.push(value);
    peak = Math.max(peak, value);
    maxDD = Math.max(maxDD, (peak - value) / peak);
  }

  const finalValue = equity[equity.length - 1];
  const wins = trades.filter((t) => t.returnPct > 0).length;
  const r2 = (v) => Math.round(v * 100) / 100;
  return {
    period: { from: bars[0].date, to: bars[bars.length - 1].date, bars: bars.length },
    capital,
    feePct,
    finalValue: r2(finalValue),
    totalReturnPct: r2((finalValue / capital - 1) * 100),
    buyAndHoldPct: r2((bars[bars.length - 1].close / bars[0].open - 1) * 100),
    maxDrawdownPct: r2(maxDD * 100),
    trades: trades.length,
    winRatePct: trades.length ? r2((wins / trades.length) * 100) : null,
    openPosition: entry ? { entryDate: entry.date, entryPrice: entry.price } : null,
    tradeList: trades.map((t) => ({ ...t, entryPrice: r2(t.entryPrice), exitPrice: r2(t.exitPrice), returnPct: r2(t.returnPct) })),
    note: 'Simulation historique : ne garantit aucun résultat futur.',
  };
}
