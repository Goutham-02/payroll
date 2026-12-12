import Decimal from 'decimal.js';

/**
 * Applies configurable statutory rounding to a Decimal amount (to whole rupees, 2 decimal string).
 * @param {Decimal|string|number} value
 * @param {'ROUND_HALF_UP'|'ROUND_UP'|'TRUNCATE'} mode
 * @returns {Decimal}
 */
export function applyStatutoryRounding(value, mode = 'ROUND_HALF_UP') {
  const dec = new Decimal(value);
  if (dec.isZero()) {
    return new Decimal(0);
  }

  switch (mode) {
    case 'ROUND_UP':
      return dec.toDecimalPlaces(0, Decimal.ROUND_CEIL);
    case 'TRUNCATE':
      return dec.toDecimalPlaces(0, Decimal.ROUND_DOWN);
    case 'ROUND_HALF_UP':
    default:
      return dec.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  }
}

export function roundMoney2(value) {
  return new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}
