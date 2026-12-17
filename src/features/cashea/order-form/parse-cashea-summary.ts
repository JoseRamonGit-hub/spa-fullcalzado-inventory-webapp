import { readOrderDetail } from "./cashea-summary/order-detail";
import { readLabeledSummary } from "./cashea-summary/labeled-summary";
import type { CasheaParseResult } from "./cashea-summary/values";
import { calculateRemainingFinancedUsd } from "./cashea-order-draft";

export type { CasheaParseResult } from "./cashea-summary/values";

const structuredFormats: ReadonlyArray<(lines: readonly string[]) => CasheaParseResult | null> = [readOrderDetail];

export function parseCasheaSummary(text: string, { deriveFinanced = true } = {}): CasheaParseResult {
  const lines = text
    .normalize("NFC")
    .split(/[\r\n\u2028\u2029]+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const fields = readSummary(lines);
  return {
    ...fields,
    financedUsd:
      fields.financedUsd ??
      (deriveFinanced
        ? calculateRemainingFinancedUsd(fields.totalUsd, fields.paidTodayUsd, fields.coupon?.initialAmountUsd ?? 0)
        : null),
  };
}

function readSummary(lines: readonly string[]): CasheaParseResult {
  for (const read of structuredFormats) {
    const fields = read(lines);
    if (fields) return fields;
  }
  return readLabeledSummary(lines);
}
