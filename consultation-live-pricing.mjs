const CANONICAL_MONTHLY = 360000;
const CANONICAL_THREE_MONTHS = 1080000;
const CANONICAL_BUNDLE = 2990000;

function formatDotsVnd(amount) {
  return String(Math.trunc(Number(amount) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function formatCompactK(amount) {
  const n = Math.trunc(Number(amount) || 0);
  if (n % 1000 === 0) {
    return `${formatDotsVnd(n / 1000)}k`;
  }
  return `${formatDotsVnd(n)}đ`;
}

function formatTrieu(amount) {
  const n = Math.trunc(Number(amount) || 0);
  if (n % 10000 === 0) {
    const millions = (n / 1000000).toFixed(n % 100000 === 0 ? 1 : 2).replace('.', ',');
    return `${millions} triệu`;
  }
  return `${formatDotsVnd(n)}đ`;
}

export function buildLivePricing(paymentConfig = null, catalogRows = []) {
  const rawDefault = Number(paymentConfig?.default_amount);
  const monthly =
    Number.isFinite(rawDefault) && rawDefault > 0
      ? Math.trunc(rawDefault)
      : CANONICAL_MONTHLY;

  const cfgPrices =
    paymentConfig?.course_prices && typeof paymentConfig.course_prices === 'object'
      ? paymentConfig.course_prices
      : {};
  const plansObj =
    cfgPrices.__plans && typeof cfgPrices.__plans === 'object' ? cfgPrices.__plans : {};
  const rawThreeMonths = Number(plansObj.three_months ?? plansObj.threeMonths);
  const threeMonths =
    Number.isFinite(rawThreeMonths) && rawThreeMonths > 0
      ? Math.trunc(rawThreeMonths)
      : monthly * 3;

  const rawBundleCfg = Number(cfgPrices.BUNDLE_YCT_ALL?.price ?? cfgPrices.BUNDLE_YCT_ALL);
  const bundleRow = Array.isArray(catalogRows)
    ? catalogRows.find((r) => (r?.course_id || r?.id) === 'BUNDLE_YCT_ALL')
    : null;
  const rawBundleRow = Number(bundleRow?.price);
  const bundle =
    Number.isFinite(rawBundleCfg) && rawBundleCfg > 0
      ? Math.trunc(rawBundleCfg)
      : Number.isFinite(rawBundleRow) && rawBundleRow > 0
        ? Math.trunc(rawBundleRow)
        : CANONICAL_BUNDLE;

  return { monthly, threeMonths, bundle };
}

export function applyLivePricing(text, pricing) {
  if (typeof text !== 'string' || !text || !pricing) return text;
  const monthly = Number(pricing.monthly) || CANONICAL_MONTHLY;
  const threeMonths = Number(pricing.threeMonths) || monthly * 3;
  const bundle = Number(pricing.bundle) || CANONICAL_BUNDLE;

  if (
    monthly === CANONICAL_MONTHLY &&
    threeMonths === CANONICAL_THREE_MONTHS &&
    bundle === CANONICAL_BUNDLE
  ) {
    return text;
  }

  let out = text;

  if (threeMonths !== CANONICAL_THREE_MONTHS) {
    out = out
      .replace(
        /(?<![0-9.,])1\.080\.000(\s*)(vnđ|vnd|đ|₫)?(?![0-9])/gi,
        (_m, sp = '', unit = '') => `${formatDotsVnd(threeMonths)}${sp}${unit}`
      )
      .replace(
        /(?<![0-9.,])1\.080\s*k(?![0-9a-zA-Z_])/gi,
        () => formatCompactK(threeMonths)
      );
  }

  if (bundle !== CANONICAL_BUNDLE) {
    out = out
      .replace(
        /(?<![0-9.,])2\.990\.000(\s*)(vnđ|vnd|đ|₫)?(?![0-9])/gi,
        (_m, sp = '', unit = '') => `${formatDotsVnd(bundle)}${sp}${unit}`
      )
      .replace(
        /(?<![0-9.,])2\.990\s*k(?![0-9a-zA-Z_])/gi,
        () => formatCompactK(bundle)
      )
      .replace(
        /(?<![0-9.,])2[.,]99\s*triệu(?![0-9a-zA-Z_])/gi,
        () => formatTrieu(bundle)
      );
  }

  if (monthly !== CANONICAL_MONTHLY) {
    out = out
      .replace(
        /(?<![0-9.,])360\.000(\s*)(vnđ|vnd|đ|₫)?(?![0-9])/gi,
        (_m, sp = '', unit = '') => `${formatDotsVnd(monthly)}${sp}${unit}`
      )
      .replace(
        /(?<![0-9.,])360\s*k(?![0-9a-zA-Z_])/gi,
        () => formatCompactK(monthly)
      );
  }

  return out;
}

export function applyLivePricingDeep(value, pricing) {
  if (!pricing) return value;
  if (
    pricing.monthly === CANONICAL_MONTHLY &&
    pricing.threeMonths === CANONICAL_THREE_MONTHS &&
    pricing.bundle === CANONICAL_BUNDLE
  ) {
    return value;
  }
  if (typeof value === 'string') return applyLivePricing(value, pricing);
  if (Array.isArray(value)) return value.map((item) => applyLivePricingDeep(item, pricing));
  if (value && typeof value === 'object') {
    const next = {};
    for (const [k, v] of Object.entries(value)) {
      next[k] = applyLivePricingDeep(v, pricing);
    }
    return next;
  }
  return value;
}
