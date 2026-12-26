const CURRENCIES = ['CUP', 'USDC'];
const RESERVED_PAYOUT_STATUSES = new Set(['pending_review', 'approved', 'paid']);

export function roundMoney(value, currency) {
  const precision = currency === 'USDC' ? 6 : 2;
  const amount = Number(value);
  if (!Number.isFinite(amount)) return 0;
  return Number((Math.round((amount + Number.EPSILON) * 10 ** precision) / 10 ** precision).toFixed(precision));
}

export function isValidMoneyAmount(value, currency) {
  if (!CURRENCIES.includes(currency)) return false;
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 && Math.abs(amount - roundMoney(amount, currency)) < 1e-9;
}

export function calculateAffiliateBalances(commissions = [], payouts = []) {
  return Object.fromEntries(CURRENCIES.map((currency) => {
    const approved = commissions.filter((item) => item.currency === currency && item.status === 'approved')
      .reduce((total, item) => total + roundMoney(item.amount, currency), 0);
    const reserved = payouts.filter((item) => item.currency === currency && RESERVED_PAYOUT_STATUSES.has(item.status))
      .reduce((total, item) => total + roundMoney(item.amount, currency), 0);
    return [currency, roundMoney(Math.max(0, approved - reserved), currency)];
  }));
}

export function canSettleAffiliatePayout(commissions = [], payouts = [], payout) {
  if (!payout || !CURRENCIES.includes(payout.currency)) return false;
  const approvedTotal = commissions
    .filter((item) => item.userId === payout.userId && item.currency === payout.currency && item.status === 'approved')
    .reduce((total, item) => total + roundMoney(item.amount, payout.currency), 0);
  const otherReserved = payouts
    .filter((item) => item.userId === payout.userId && item.currency === payout.currency && item.id !== payout.id && RESERVED_PAYOUT_STATUSES.has(item.status))
    .reduce((total, item) => total + roundMoney(item.amount, payout.currency), 0);
  return roundMoney(approvedTotal - otherReserved - roundMoney(payout.amount, payout.currency), payout.currency) >= 0;
}
