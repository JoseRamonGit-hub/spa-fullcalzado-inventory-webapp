export function toCents(amount: number): number {
  return Math.round(amount * 100);
}

export function fromCents(cents: number): number {
  return cents / 100;
}

export function roundCents(amount: number): number {
  return fromCents(toCents(amount));
}

export function convertUsdToVes(amountUsd: number, exchangeRate: number): number {
  const rateInTenThousandths = BigInt(Math.round(exchangeRate * 10_000));
  // Igual que round(numeric, 2) en Postgres, incluso en el medio centavo.
  const exactCents = BigInt(toCents(Math.abs(amountUsd))) * rateInTenThousandths;
  return Math.sign(amountUsd) * fromCents(Number((exactCents + 5_000n) / 10_000n));
}

export function hasAtMostDecimals(value: number, maxDecimals: number): boolean {
  if (!Number.isFinite(value)) return false;
  const scaled = value * 10 ** maxDecimals;
  if (!Number.isFinite(scaled) || Math.abs(scaled) > Number.MAX_SAFE_INTEGER) return false;
  return Math.abs(scaled - Math.round(scaled)) <= 1e-6;
}
