export const DEFAULT_AFFILIATE_RATES = Object.freeze({
  marketplaceBps: 200,
  advertisingBps: 1000,
  brandCampaignBps: 1000,
  attributionDays: 30,
});

export function normalizeAffiliateRates(input = {}) {
  const fields = ['marketplaceBps', 'advertisingBps', 'brandCampaignBps'];
  const rates = {};
  for (const field of fields) {
    const value = input[field] === undefined ? DEFAULT_AFFILIATE_RATES[field] : Number(input[field]);
    if (!Number.isInteger(value) || value < 0 || value > 3000) {
      throw new RangeError(`La tarifa ${field} debe estar entre 0 y 3000 puntos básicos.`);
    }
    rates[field] = value;
  }
  return { ...DEFAULT_AFFILIATE_RATES, ...rates, attributionDays: 30 };
}

export function calculateAffiliateCommission(baseAmount, rateBps, currency) {
  const base = Number(baseAmount);
  const rate = Number(rateBps);
  if (!Number.isFinite(base) || base <= 0 || !Number.isInteger(rate) || rate < 0 || rate > 3000) return 0;
  const precision = currency === 'USDC' ? 6 : 2;
  const factor = 10 ** precision;
  return Number((Math.round((base * rate / 10000 + Number.EPSILON) * factor) / factor).toFixed(precision));
}
