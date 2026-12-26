import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateAffiliateBalances, isValidMoneyAmount, roundMoney } from './affiliate-balance.mjs';

test('separa CUP y USDC sin convertir ni mezclar monedas', () => {
  assert.deepEqual(calculateAffiliateBalances([
    { currency: 'CUP', status: 'approved', amount: 1500 },
    { currency: 'USDC', status: 'approved', amount: 12.5 },
  ]), { CUP: 1500, USDC: 12.5 });
});

test('descuenta reservas solo de la misma moneda', () => {
  assert.deepEqual(calculateAffiliateBalances([
    { currency: 'CUP', status: 'approved', amount: 1000 },
    { currency: 'USDC', status: 'approved', amount: 20 },
  ], [
    { currency: 'CUP', status: 'pending_review', amount: 250 },
    { currency: 'USDC', status: 'approved', amount: 4 },
  ]), { CUP: 750, USDC: 16 });
});

test('ignora comisiones no aprobadas y retiros rechazados', () => {
  assert.deepEqual(calculateAffiliateBalances([
    { currency: 'CUP', status: 'pending', amount: 900 },
    { currency: 'CUP', status: 'approved', amount: 500 },
  ], [{ currency: 'CUP', status: 'rejected', amount: 300 }]), { CUP: 500, USDC: 0 });
});

test('limita a cero un saldo negativo por reservas', () => {
  assert.deepEqual(calculateAffiliateBalances(
    [{ currency: 'CUP', status: 'approved', amount: 100 }],
    [{ currency: 'CUP', status: 'paid', amount: 125 }]
  ), { CUP: 0, USDC: 0 });
});

test('aplica precisión monetaria por moneda', () => {
  assert.equal(roundMoney(1.239, 'CUP'), 1.24);
  assert.equal(roundMoney(1.1234567, 'USDC'), 1.123457);
  assert.equal(isValidMoneyAmount(1.23, 'CUP'), true);
  assert.equal(isValidMoneyAmount(1.234, 'CUP'), false);
  assert.equal(isValidMoneyAmount(1.234567, 'USDC'), true);
  assert.equal(isValidMoneyAmount(1.2345678, 'USDC'), false);
});
