const CENTS_SCALE = 2;
const RATE_SCALE = 4;
const RATE_FACTOR = 10_000n;

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

function splitDecimal(value: number): { digits: bigint; exponent: number } {
  const [mantissa, expPart] = String(Math.abs(value)).split("e");
  const exp = expPart ? Number(expPart) : 0;
  const [intPart, fracPart = ""] = mantissa.split(".");
  return {
    digits: BigInt(`${intPart}${fracPart}`),
    exponent: exp - fracPart.length,
  };
}

function roundHalfAwayFromZero(numerator: bigint, denominator: bigint): bigint {
  if (numerator === 0n) return 0n;
  const negative = numerator < 0n !== denominator < 0n;
  const absNum = numerator < 0n ? -numerator : numerator;
  const absDen = denominator < 0n ? -denominator : denominator;
  const rounded = (2n * absNum + absDen) / (2n * absDen);
  return negative && rounded !== 0n ? -rounded : rounded;
}

function parseDecimalToScaledBigInt(value: number, scale: number): bigint {
  if (!Number.isFinite(value)) {
    throw new RangeError(`Expected a finite decimal number, received ${value}`);
  }
  if (value === 0) return 0n;

  const { digits, exponent } = splitDecimal(value);
  const shift = exponent + scale;
  const absScaled = shift >= 0 ? digits * 10n ** BigInt(shift) : roundHalfAwayFromZero(digits, 10n ** BigInt(-shift));
  return value < 0 && absScaled !== 0n ? -absScaled : absScaled;
}

function parsePositiveRate(exchangeRate: number): bigint {
  const rateInTenThousandths = parseDecimalToScaledBigInt(exchangeRate, RATE_SCALE);
  if (rateInTenThousandths <= 0n) {
    throw new RangeError("La tasa de cambio debe ser mayor a 0");
  }
  return rateInTenThousandths;
}

function bigIntToScaledNumber(scaled: bigint, divisor: number): number {
  return normalizeZero(Number(scaled) / divisor);
}

export function toCents(amount: number): number {
  return normalizeZero(Number(parseDecimalToScaledBigInt(amount, CENTS_SCALE)));
}

export function fromCents(cents: number): number {
  return normalizeZero(cents / 100);
}

export function roundCents(amount: number): number {
  return fromCents(toCents(amount));
}

export function isValidExchangeRate(rate: number | null | undefined): rate is number {
  return typeof rate === "number" && Number.isFinite(rate) && rate > 0;
}

export function roundRate(rate: number): number {
  return bigIntToScaledNumber(parseDecimalToScaledBigInt(rate, RATE_SCALE), 10_000);
}

export function multiplyUsdByQuantity(unitPriceUsd: number, quantity: number): number {
  return fromCents(toCents(unitPriceUsd) * quantity);
}

export function sumAmounts(amounts: readonly number[]): number {
  let totalCents = 0n;
  for (const amount of amounts) {
    totalCents += parseDecimalToScaledBigInt(amount, CENTS_SCALE);
  }
  return bigIntToScaledNumber(totalCents, 100);
}

export function convertUsdToVes(amountUsd: number, exchangeRate: number): number {
  const usdCents = parseDecimalToScaledBigInt(amountUsd, CENTS_SCALE);
  const rateInTenThousandths = parsePositiveRate(exchangeRate);
  const vesCents = roundHalfAwayFromZero(usdCents * rateInTenThousandths, RATE_FACTOR);
  return bigIntToScaledNumber(vesCents, 100);
}

export function convertVesToUsd(amountVes: number, exchangeRate: number): number {
  const vesCents = parseDecimalToScaledBigInt(amountVes, CENTS_SCALE);
  const rateInTenThousandths = parsePositiveRate(exchangeRate);
  const usdCents = roundHalfAwayFromZero(vesCents * RATE_FACTOR, rateInTenThousandths);
  return bigIntToScaledNumber(usdCents, 100);
}

export function allocateVesAmounts(amountsUsd: readonly number[], exchangeRate: number): number[] {
  const rateInTenThousandths = parsePositiveRate(exchangeRate);
  if (amountsUsd.length === 0) return [];

  let totalUsdCents = 0n;
  const items = amountsUsd.map((amountUsd, index) => {
    const usdCents = parseDecimalToScaledBigInt(amountUsd, CENTS_SCALE);
    totalUsdCents += usdCents;
    const exactTenThousandthCents = usdCents * rateInTenThousandths;
    // BigInt division truncates toward zero, matching PostgreSQL trunc(numeric).
    const baseCents = exactTenThousandthCents / RATE_FACTOR;
    const remainder = exactTenThousandthCents - baseCents * RATE_FACTOR;
    return { index, cents: baseCents, remainder };
  });

  const totalVesCents = roundHalfAwayFromZero(totalUsdCents * rateInTenThousandths, RATE_FACTOR);
  const baseSum = items.reduce((sum, item) => sum + item.cents, 0n);
  const diff = totalVesCents - baseSum;

  if (diff !== 0n) {
    const step = diff > 0n ? 1n : -1n;
    const count = Number(diff > 0n ? diff : -diff);
    const ranked = [...items].sort((left, right) => {
      if (left.remainder !== right.remainder) {
        return diff > 0n ? (left.remainder > right.remainder ? -1 : 1) : left.remainder < right.remainder ? -1 : 1;
      }
      return left.index - right.index;
    });
    for (let i = 0; i < count; i++) {
      ranked[i].cents += step;
    }
  }

  return items.map((item) => bigIntToScaledNumber(item.cents, 100));
}

export function calculateImpliedRate(amountVes: number, amountUsd: number): number | null {
  const usdCents = parseDecimalToScaledBigInt(amountUsd, CENTS_SCALE);
  if (usdCents <= 0n) return null;
  const vesCents = parseDecimalToScaledBigInt(amountVes, CENTS_SCALE);
  const rateTenThousandths = roundHalfAwayFromZero(vesCents * RATE_FACTOR, usdCents);
  if (rateTenThousandths <= 0n) return null;
  return bigIntToScaledNumber(rateTenThousandths, 10_000);
}

export function hasAtMostDecimals(value: number, maxDecimals: number): boolean {
  if (!Number.isFinite(value)) return false;
  const scaled = value * 10 ** maxDecimals;
  if (!Number.isFinite(scaled) || Math.abs(scaled) > Number.MAX_SAFE_INTEGER) return false;
  if (value === 0) return true;

  const { digits, exponent } = splitDecimal(value);
  const shift = exponent + maxDecimals;
  if (shift >= 0) return true;
  return digits % 10n ** BigInt(-shift) === 0n;
}

export type CasheaVesBreakdown = {
  paidTodayVes: number;
  receivableVes: number;
  isSquared: boolean;
};

export function calculateCasheaVesBreakdown({
  totalUsd,
  paidTodayUsd,
  receivableUsd,
  exchangeRate,
  saleTotalUsd,
}: {
  totalUsd: number;
  paidTodayUsd: number;
  receivableUsd: number;
  exchangeRate: number;
  saleTotalUsd?: number | null;
}): CasheaVesBreakdown {
  const totalCents = toCents(totalUsd);
  const paidTodayCents = toCents(paidTodayUsd);
  const receivableCents = toCents(receivableUsd);
  const saleTotalCents = saleTotalUsd == null ? null : toCents(saleTotalUsd);

  const paidTodayVes = convertUsdToVes(paidTodayUsd, exchangeRate);
  const isSquared =
    saleTotalCents !== null && totalCents === saleTotalCents && paidTodayCents + receivableCents === saleTotalCents;

  const receivableVes = isSquared
    ? fromCents(toCents(convertUsdToVes(totalUsd, exchangeRate)) - toCents(paidTodayVes))
    : convertUsdToVes(receivableUsd, exchangeRate);

  return { paidTodayVes, receivableVes, isSquared };
}
