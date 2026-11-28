import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sma, ema, rsi, macd, bollinger, atr } from '../src/indicators.js';
import { backtest } from '../src/strategies.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

test('sma', () => {
  assert.deepEqual(sma([1, 2, 3, 4, 5], 3), [null, null, 2, 3, 4]);
});

test('ema démarre sur la sma puis lisse', () => {
  const e = ema([1, 2, 3, 4, 5], 3);
  assert.equal(e[1], null);
  close(e[2], 2);
  close(e[3], 3);
  close(e[4], 4);
});

test('rsi : 100 si hausse continue, 0 si baisse continue', () => {
  const up = Array.from({ length: 30 }, (_, i) => i + 1);
  assert.equal(rsi(up, 14).at(-1), 100);
  close(rsi([...up].reverse(), 14).at(-1), 0);
});

test('macd et bollinger ont la bonne longueur', () => {
  const v = Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 3) * 5);
  const m = macd(v);
  assert.equal(m.macd.length, 60);
  assert.ok(m.histogram.at(-1) != null);
  const b = bollinger(v);
  assert.ok(b.upper.at(-1) > b.middle.at(-1) && b.middle.at(-1) > b.lower.at(-1));
});

test('atr sur barres constantes', () => {
  const bars = Array.from({ length: 20 }, () => ({ high: 11, low: 9, close: 10 }));
  close(atr(bars, 14).at(-1), 2);
});

test('backtest sma_cross sur une série en V achète puis garde la position', () => {
  const prices = [...Array.from({ length: 40 }, (_, i) => 100 - i), ...Array.from({ length: 40 }, (_, i) => 61 + i * 2)];
  const bars = prices.map((p, i) => ({ date: `d${i}`, open: p, high: p + 1, low: p - 1, close: p, volume: 0 }));
  const r = backtest(bars, 'sma_cross', { fast: 5, slow: 20 }, { capital: 1000, feePct: 0 });
  assert.ok(r.openPosition, 'position ouverte attendue');
  assert.ok(r.finalValue > 1000);
});
