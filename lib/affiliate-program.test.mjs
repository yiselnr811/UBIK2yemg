import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_AFFILIATE_RATES, normalizeAffiliateRates, calculateAffiliateCommission } from './affiliate-program.mjs';

test('usa las tarifas iniciales aprobadas y atribución de 30 días', () => {
  assert.deepEqual(normalizeAffiliateRates(), DEFAULT_AFFILIATE_RATES);
});

test('permite configurar tarifas válidas y rechaza valores fuera del límite', () => {
  assert.deepEqual(normalizeAffiliateRates({ marketplaceBps: 250, advertisingBps: 900, brandCampaignBps: 1200 }), {
    marketplaceBps: 250, advertisingBps: 900, brandCampaignBps: 1200, attributionDays: 30,
  });
  assert.throws(() => normalizeAffiliateRates({ advertisingBps: 3001 }), RangeError);
});

test('calcula comisiones sin mezclar CUP y USDC', () => {
  assert.equal(calculateAffiliateCommission(1000, 200, 'CUP'), 20);
  assert.equal(calculateAffiliateCommission(100, 1000, 'USDC'), 10);
  assert.equal(calculateAffiliateCommission(1, 1000, 'USDC'), 0.1);
});
