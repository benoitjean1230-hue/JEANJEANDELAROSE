// Indicateurs techniques calculés en pur JavaScript.
// Chaque fonction renvoie un tableau de même longueur que l'entrée, avec null tant que la fenêtre n'est pas remplie.

export function sma(values, period) {
  const out = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function ema(values, period) {
  const out = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

// RSI de Wilder.
export function rsi(values, period = 14) {
  const out = new Array(values.length).fill(null);
  if (values.length <= period) return out;
  let gain = 0, loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = values[i] - values[i - 1];
    if (d >= 0) gain += d; else loss -= d;
  }
  gain /= period; loss /= period;
  out[period] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  for (let i = period + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return out;
}

export function macd(values, fast = 12, slow = 26, signal = 9) {
  const f = ema(values, fast);
  const s = ema(values, slow);
  const line = values.map((_, i) => (f[i] != null && s[i] != null ? f[i] - s[i] : null));
  const start = line.findIndex((v) => v != null);
  const sig = new Array(values.length).fill(null);
  if (start >= 0) {
    const e = ema(line.slice(start), signal);
    e.forEach((v, j) => (sig[start + j] = v));
  }
  const hist = line.map((v, i) => (v != null && sig[i] != null ? v - sig[i] : null));
  return { macd: line, signal: sig, histogram: hist };
}

export function bollinger(values, period = 20, mult = 2) {
  const mid = sma(values, period);
  const upper = new Array(values.length).fill(null);
  const lower = new Array(values.length).fill(null);
  for (let i = period - 1; i < values.length; i++) {
    const win = values.slice(i - period + 1, i + 1);
    const sd = Math.sqrt(win.reduce((a, v) => a + (v - mid[i]) ** 2, 0) / period);
    upper[i] = mid[i] + mult * sd;
    lower[i] = mid[i] - mult * sd;
  }
  return { middle: mid, upper, lower };
}

// ATR de Wilder, sur des barres { high, low, close }.
export function atr(bars, period = 14) {
  const out = new Array(bars.length).fill(null);
  const tr = bars.map((b, i) =>
    i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - bars[i - 1].close), Math.abs(b.low - bars[i - 1].close)),
  );
  if (bars.length < period) return out;
  let prev = tr.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < bars.length; i++) {
    prev = (prev * (period - 1) + tr[i]) / period;
    out[i] = prev;
  }
  return out;
}

const round = (v) => (v == null ? null : Math.round(v * 10000) / 10000);

/**
 * Calcule les indicateurs demandés sur une série de barres.
 * specs : [{ name: 'sma'|'ema'|'rsi'|'macd'|'bollinger'|'atr', period?, fast?, slow?, signal?, mult? }]
 */
export function compute(bars, specs) {
  const closes = bars.map((b) => b.close);
  const result = {};
  for (const s of specs) {
    switch (s.name) {
      case 'sma': result[`sma${s.period ?? 20}`] = sma(closes, s.period ?? 20).map(round); break;
      case 'ema': result[`ema${s.period ?? 20}`] = ema(closes, s.period ?? 20).map(round); break;
      case 'rsi': result[`rsi${s.period ?? 14}`] = rsi(closes, s.period ?? 14).map(round); break;
      case 'atr': result[`atr${s.period ?? 14}`] = atr(bars, s.period ?? 14).map(round); break;
      case 'macd': {
        const m = macd(closes, s.fast ?? 12, s.slow ?? 26, s.signal ?? 9);
        result.macd = m.macd.map(round); result.macd_signal = m.signal.map(round); result.macd_hist = m.histogram.map(round);
        break;
      }
      case 'bollinger': {
        const b = bollinger(closes, s.period ?? 20, s.mult ?? 2);
        result.bb_middle = b.middle.map(round); result.bb_upper = b.upper.map(round); result.bb_lower = b.lower.map(round);
        break;
      }
      default: throw new Error(`Indicateur inconnu : ${s.name}`);
    }
  }
  return result;
}
