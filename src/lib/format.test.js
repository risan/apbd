import assert from 'node:assert/strict';
import test from 'node:test';
import { formatChange, formatRupiah, formatShare } from './format.js';

test('an amount has three digits and a word', () => {
  assert.equal(formatRupiah(6961435964181, 'id'), 'Rp6,96 triliun');
  assert.equal(formatRupiah(6899662950680, 'en'), 'Rp6.90 trillion');
  assert.equal(formatRupiah(1812345, 'id'), 'Rp1,81 juta');
  assert.equal(formatRupiah(999_900_000_000, 'id'), 'Rp1,00 triliun');
  assert.equal(formatRupiah(-2_500_000, 'id'), '-Rp2,50 juta');
  assert.equal(formatRupiah(1500, 'id'), 'Rp1.500');
});

test('a share that is not known is a dash', () => {
  assert.equal(formatShare(null, 'id'), '–');
  assert.equal(formatShare(0.374, 'id'), '37%');
});

test('a growth has a plus, and a change that is not known is a dash', () => {
  assert.equal(formatChange(-0.618, 'id'), '-62%');
  assert.equal(formatChange(0.1, 'en'), '+10%');
  assert.equal(formatChange(0, 'en'), '0%');
  assert.equal(formatChange(null, 'id'), '–');
});
