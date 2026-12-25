import { convertUsdToVes, sumAmounts } from "@/utils/money";

type CurrencyTotalItem = {
  totalUsd: number;
  totalVes: number;
};

export type CurrencyTotals = {
  usd: number;
  ves: number;
};

export function sumCurrencyTotals(items: readonly CurrencyTotalItem[], exchangeRate?: number): CurrencyTotals {
  const usd = sumAmounts(items.map((item) => item.totalUsd));
  const ves =
    exchangeRate !== undefined && Number.isFinite(exchangeRate) && exchangeRate > 0
      ? convertUsdToVes(usd, exchangeRate)
      : sumAmounts(items.map((item) => item.totalVes));

  return { usd, ves };
}
