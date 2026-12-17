import type { CasheaDepositInput, CasheaOrder } from "@/types";
import { isCalendarDate } from "@/utils/formatters";
import { fromCents, hasAtMostDecimals, toCents } from "@/utils/money";
import { summarizePendingCasheaOrders, type SummableCasheaOrder } from "../data/cashea-receivables";
import { DRAFT_MESSAGES, parseAmountCents } from "../order-form/cashea-order-draft";

export type CasheaDepositDraft = {
  receivedVes: number | null;
  depositDate: string;
  reference: string;
  appliedRate: number | null;
};

export type CasheaDepositPreview = {
  expectedNetUsd: number;
  receivedVes: number | null;
  impliedRate: number | null;
  receivedUsd: number | null;
  differenceUsd: number | null;
  hasDiscrepancy: boolean;
};

type CasheaDepositEvaluation = {
  fieldErrors: Partial<Record<keyof CasheaDepositDraft, string>>;
  preview: CasheaDepositPreview;
  deposit: CasheaDepositInput | null;
};

const DISCREPANCY_TOLERANCE_CENTS = 5;

export const CASHEA_DEPOSIT_REGISTER_ERROR_MESSAGE =
  "No se pudo registrar el Depósito Cashea. Revisa la conexión e intenta de nuevo.";

export const CASHEA_VES_INPUT_PROPS = {
  compact: true,
  leftAddon: "Bs.",
  className: "text-sm",
} as const;

export function createCasheaDepositDraft(today: string): CasheaDepositDraft {
  return { receivedVes: null, depositDate: today, reference: "", appliedRate: null };
}

function validateRate(value: number | null): { rate: number } | { error: string } | null {
  if (value === null) return null;
  if (!Number.isFinite(value) || !hasAtMostDecimals(value, 4)) {
    return { error: "Tasa inválida, máximo cuatro decimales" };
  }
  return value > 0 ? { rate: value } : { error: DRAFT_MESSAGES.mustBePositive };
}

export function evaluateCasheaDepositDraft(
  draft: CasheaDepositDraft,
  orders: readonly (Pick<CasheaOrder, "id"> & SummableCasheaOrder)[],
  today: string,
  options?: { expectedNetUsdOverride?: number },
): CasheaDepositEvaluation {
  const fieldErrors: CasheaDepositEvaluation["fieldErrors"] = {};

  const received = parseAmountCents(draft.receivedVes);
  if ("error" in received) fieldErrors.receivedVes = received.error;
  else if (received.cents <= 0) fieldErrors.receivedVes = DRAFT_MESSAGES.mustBePositive;

  const depositDate = draft.depositDate.trim();
  if (!isCalendarDate(depositDate)) fieldErrors.depositDate = "Fecha inválida";
  else if (depositDate > today) fieldErrors.depositDate = "No puede ser una fecha futura";

  const appliedRate = validateRate(draft.appliedRate);
  if (appliedRate && "error" in appliedRate) fieldErrors.appliedRate = appliedRate.error;

  const expectedNetUsd = options?.expectedNetUsdOverride ?? summarizePendingCasheaOrders(orders).expected_net_usd;
  const expectedNetCents = toCents(expectedNetUsd);
  const receivedVes = fieldErrors.receivedVes || !("cents" in received) ? null : fromCents(received.cents);
  const rate = appliedRate && "rate" in appliedRate ? appliedRate.rate : null;
  const receivedUsdCents = receivedVes !== null && rate !== null ? toCents(receivedVes / rate) : null;
  const differenceCents = receivedUsdCents === null ? null : expectedNetCents - receivedUsdCents;

  const preview: CasheaDepositPreview = {
    expectedNetUsd,
    receivedVes,
    impliedRate: receivedVes !== null && expectedNetCents > 0 ? receivedVes / expectedNetUsd : null,
    receivedUsd: receivedUsdCents === null ? null : fromCents(receivedUsdCents),
    differenceUsd: differenceCents === null ? null : fromCents(differenceCents),
    hasDiscrepancy: differenceCents !== null && Math.abs(differenceCents) >= DISCREPANCY_TOLERANCE_CENTS,
  };

  const deposit =
    orders.length > 0 && receivedVes !== null && Object.keys(fieldErrors).length === 0
      ? {
          orderIds: orders.map((order) => order.id),
          receivedVes,
          depositDate,
          appliedRate: rate,
          reference: draft.reference.trim() || null,
        }
      : null;

  return { fieldErrors, preview, deposit };
}
