// Récupération de cours gratuits et différés (Yahoo chart JSON, repli sur Stooq CSV).
// Aucune clé d'API, aucune donnée personnelle envoyée.

const UA = 'Mozilla/5.0 (compatible; claudeverstradingview/0.1)';

const RANGES = ['1mo', '3mo', '6mo', '1y', '2y', '5y', '10y', 'max'];
const INTERVALS = ['1d', '1wk', '1mo'];

export { RANGES, INTERVALS };

/**
 * @typedef {{ date: string, open: number, high: number, low: number, close: number, volume: number }} Bar
 */

async function fetchWithTimeout(url, ms = 15000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { headers: { 'User-Agent': UA }, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

/** @returns {Promise<{ source: string, currency: string|null, bars: Bar[] }>} */
async function fromYahoo(symbol, range, interval) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}&includePrePost=false`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`Yahoo HTTP ${res.status}`);
  const json = await res.json();
  const r = json?.chart?.result?.[0];
  if (!r) throw new Error(json?.chart?.error?.description || 'Yahoo : aucun résultat');
  const ts = r.timestamp || [];
  const q = r.indicators?.quote?.[0] || {};
  const bars = [];
  for (let i = 0; i < ts.length; i++) {
    const close = q.close?.[i];
    if (close == null) continue;
    bars.push({
      date: new Date(ts[i] * 1000).toISOString().slice(0, 10),
      open: q.open?.[i] ?? close,
      high: q.high?.[i] ?? close,
      low: q.low?.[i] ?? close,
      close,
      volume: q.volume?.[i] ?? 0,
    });
  }
  if (!bars.length) throw new Error('Yahoo : série vide');
  return { source: 'yahoo', currency: r.meta?.currency ?? null, bars };
}

const STOOQ_INTERVAL = { '1d': 'd', '1wk': 'w', '1mo': 'm' };
const RANGE_DAYS = { '1mo': 31, '3mo': 92, '6mo': 183, '1y': 366, '2y': 731, '5y': 1827, '10y': 3653, max: Infinity };

async function fromStooq(symbol, range, interval) {
  // Stooq : actions US en "aapl.us" ; on ajoute .us si aucun suffixe.
  const s = symbol.includes('.') ? symbol.toLowerCase() : `${symbol.toLowerCase()}.us`;
  const url = `https://stooq.com/q/d/l/?s=${encodeURIComponent(s)}&i=${STOOQ_INTERVAL[interval]}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`Stooq HTTP ${res.status}`);
  const text = (await res.text()).trim();
  const lines = text.split(/\r?\n/);
  if (!/^Date,/i.test(lines[0] || '')) throw new Error('Stooq : réponse inattendue');
  const cutoff = Date.now() - RANGE_DAYS[range] * 86400000;
  const bars = [];
  for (const line of lines.slice(1)) {
    const [date, open, high, low, close, volume] = line.split(',');
    const c = Number(close);
    if (!date || !Number.isFinite(c)) continue;
    if (Date.parse(date) < cutoff) continue;
    bars.push({ date, open: Number(open), high: Number(high), low: Number(low), close: c, volume: Number(volume) || 0 });
  }
  if (!bars.length) throw new Error('Stooq : série vide');
  return { source: 'stooq', currency: null, bars };
}

export async function getHistory(symbol, range = '1y', interval = '1d') {
  if (!/^[A-Za-z0-9.^=\-]{1,20}$/.test(symbol)) throw new Error(`Symbole invalide : ${symbol}`);
  if (!RANGES.includes(range)) throw new Error(`Période invalide : ${range}`);
  if (!INTERVALS.includes(interval)) throw new Error(`Intervalle invalide : ${interval}`);
  const errors = [];
  for (const fn of [fromYahoo, fromStooq]) {
    try {
      return { symbol: symbol.toUpperCase(), range, interval, ...(await fn(symbol, range, interval)) };
    } catch (e) {
      errors.push(e.message);
    }
  }
  throw new Error(`Impossible de récupérer ${symbol} : ${errors.join(' | ')}`);
}

export async function getQuote(symbol) {
  const h = await getHistory(symbol, '1mo', '1d');
  const bars = h.bars;
  const last = bars[bars.length - 1];
  const prev = bars[bars.length - 2];
  const change = prev ? last.close - prev.close : null;
  return {
    symbol: h.symbol,
    source: h.source,
    currency: h.currency,
    date: last.date,
    last: last.close,
    previousClose: prev?.close ?? null,
    change,
    changePct: prev ? (change / prev.close) * 100 : null,
    note: 'Cours gratuits et différés, à titre indicatif.',
  };
}
