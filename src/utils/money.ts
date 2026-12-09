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

export type ParsedDecimalAmount = { cents: number } | { error: string };

type ParseDecimalAmountMessages = {
  required?: string;
  invalid?: string;
  tooManyDecimals?: string;
};

const DEFAULT_DECIMAL_MESSAGES: Required<ParseDecimalAmountMessages> = {
  required: "Campo obligatorio",
  invalid: "Monto inválido",
  tooManyDecimals: "Máximo dos decimales",
};

export function parseDecimalAmount(rawValue: string, messages: ParseDecimalAmountMessages = {}): ParsedDecimalAmount {
  const { required, invalid, tooManyDecimals } = { ...DEFAULT_DECIMAL_MESSAGES, ...messages };
  const value = rawValue.trim();
  if (value === "") return { error: required };

  const match = /^(-?)(\d+)(?:[.,](\d+))?$/.exec(value);
  if (!match) return { error: invalid };

  const [, sign, integerPart, decimalPart = ""] = match;
  if (decimalPart.length > 2) return { error: tooManyDecimals };

  const cents = Number(integerPart) * 100 + Number(decimalPart.padEnd(2, "0"));
  return { cents: sign === "-" ? -cents : cents };
}
