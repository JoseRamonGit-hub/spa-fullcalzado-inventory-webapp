# Cashea Cross-Module Invariants

Read this before modifying Cashea or any module it touches (Sales, Returns, Movements, Product Detail, Cash Closes, Dashboard, Sale/Return modals). For domain rationale and vocabulary, see `GLOSSARY.md` and `docs/adr/0002–0004`.

## Order status visibility outside Cashea

- **Keep `pending`, `collected`, and `voided` with `void_reason = 'customer_return'`.** A `customer_return` void remains part of `Por cobrar Cashea` on its `sale_date`, compensates via `Cashea anulado por devolución` on its `voided_at` date, and keeps its visual link across Sales, Returns, Movements, and Product History.
- **Exclude `void_reason = 'registration_error'` everywhere outside Cashea.** Treating a `registration_error` order as Cashea miscomputes totals, hides the retroactive attach action, or marks a regular cash sale/replacement as Cashea. Reuse `getRelevantCasheaOrder` from `@/features/cashea` in UI code and filter `(status <> 'voided' or void_reason = 'customer_return')` in SQL.
- **Receivable amount includes initial coupon.** Cash-flow and close math always uses `financed_usd + initial_coupon_usd` (`getCasheaReceivableUsd`), while `Monto financiado` and `Cupón de cuota inicial` remain distinct labels in summaries and dialogs (`GLOSSARY.md`).

## Cashea returns and replacements (`process_cashea_return`)

- **Replacements create a separate `sales` row, not `transactions.return_id`.** `returns` stores `type = 'refund'` plus `origin_sale_id`, `origin_cashea_order_id`, and `replacement_sale_id`. Because `transactions.return_id` is `NULL` on the replacement sale:
  - Returns UI (`Movimientos`, `Salidas` KPI, expanded rows, and `Tipo` badge/filter) must read `replacement_sale.transactions` alongside `transactions` and classify `replacement_sale != null` as **Cambio** — except when drilling down from a Cash Close (`closedAt` present), which must filter strictly by DB `returns.type` to match the ledger line.
  - Movements and Product History must detect replacement exits via `returns.replacement_sale_id = inventory_movements.sale_id` (not `return_id` alone) so replacement exits display as **Cambio** rather than plain **Venta**.
  - Same-transaction `return` + `exit` pairs share `now()`; preserve `exit` before `return` in newest-first queries and `return` before `exit` in chronological stock series.
- **Live-order returns (`origin_sale_id` set, `origin_cashea_order_id` null)** link to the sale's active Cashea order via `origin_sale_id`; resolve Cashea context through both `origin_cashea_order_id` and `origin_sale_id`.
- **Ignore retroactively attached replacement orders.** When computing a return's cash delta, only consider a replacement sale's Cashea order created with the sale (`attached_at IS NULL`) and not voided as `registration_error`.

## SQL and Cash Close coupling

- **Single summary source:** `private.get_sales_period_summary` feeds `get_cash_close_summary`, `get_sales_summary`, `get_dashboard_daily_metrics`, and `generate_daily_cash_close`; keep `get_unclosed_cash_close_days` aligned with any change to receivable or voided-return rules.
- **Closed past days stay immutable:** attaching, adjusting, or voiding a Cashea order on a past closed date must leave the saved `cash_closes` snapshot untouched; past closed views must render saved snapshot figures with `closedAt` rather than live summary figures.
- **Movement lineage:** `inventory_movements.sale_id` (set by `private.process_sale_transaction`) is the link from Movements and Product History to `cashea_orders` and `returns.replacement_sale_id`. Keep `inventory_movements.price_usd` equal to the actual transaction/return line price (`new.price_usd`).

## Cache invalidation boundaries

- **Order lifecycle mutations** (attach, adjust, void): invalidate `cashea`, `transactions`, `returns`, `products` (covers Product History), `movements`, `cash-closes` (`summaries` + `unclosed`), and `dashboard`.
- **Deposit mutations** (register, register across businesses, revert): invalidate `cashea`, `transactions`, `products`, and `movements` for every affected `businessId`.
- **Sale & Return mutations** (including standalone `ReturnModal`): invalidate `cashea` alongside `transactions`, `returns`, `products`, `movements`, `cash-closes`, and `dashboard`.
