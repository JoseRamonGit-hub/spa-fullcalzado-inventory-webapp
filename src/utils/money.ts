/**
 * Utilidades de aritmética monetaria en centavos para evitar derivas de coma flotante.
 */

export function toCents(amount: number): number {
  return Math.round(amount * 100);
}

export function fromCents(cents: number): number {
  return cents / 100;
}

export function roundCents(amount: number): number {
  return fromCents(toCents(amount));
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

/** Interpreta un importe decimal con punto o coma y hasta dos decimales, trabajando en centavos. */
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
