import { convertUsdToVes, isValidExchangeRate, sumAmounts } from "@/utils/money";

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
  const ves = isValidExchangeRate(exchangeRate)
    ? convertUsdToVes(usd, exchangeRate)
    : sumAmounts(items.map((item) => item.totalVes));

  return { usd, ves };
}
