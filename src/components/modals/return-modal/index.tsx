import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowUpRight, Info } from "lucide-react";
import { ResponsiveModal } from "@/components/modals/shared/responsive-modal";
import { useModalExchangeRate } from "@/components/modals/shared/use-modal-exchange-rate";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { useCan } from "@/features/auth";
import { CasheaLogoIcon } from "@/features/cashea";
import { useReturnableDeliveries } from "@/features/returns";
import type { ReturnDeliveryOrigin } from "@/types";
import { usePendingReturn } from "./hooks/use-pending-return";
import { useSubmitReturn } from "./hooks/use-submit-return";
import { OriginDeliveryForm } from "./components/origin-delivery-form";
import { ProductReturnForm } from "./components/product-return-form";
import { ReturnItemsPanel } from "./components/return-items-panel";
import { ReturnSummaryFooter } from "./components/return-summary-footer";
import { ConfirmReturnDialog } from "./components/confirm-return-dialog";
import { getReturnPermissionBlock } from "./return-presentation";
import type { PendingReturnItem, PendingExchangeItem, ReturnSummary } from "./types";
import { useModalKeyboardShortcuts } from "@/components/modals/shared/use-modal-keyboard-shortcuts";
import { convertUsdToVes, multiplyUsdByQuantity } from "@/utils/money";

type ReturnTabValue = "return" | "exchange";

type ReturnModalProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  origin?: ReturnDeliveryOrigin | null;
};

function getOriginKey(origin?: ReturnDeliveryOrigin | null): string | null {
  if (!origin) return null;
  if (origin.kind === "sale") return `sale:${origin.saleId}`;
  if (origin.kind === "exchange") return `exchange:${origin.returnId}`;
  return `legacy:${origin.transactionId}`;
}

export function ReturnModal({ isOpen, onOpenChange, origin = null }: ReturnModalProps) {
  const navigate = useNavigate();
  const exchangeRate = useModalExchangeRate();
  const canOperate = useCan("operations.use");
  const canRefund = useCan("returns.refund");

  const [activeTab, setActiveTab] = useState<ReturnTabValue>("return");
  const [isConfirmDialogOpen, setIsConfirmDialogOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [detachedOriginKey, setDetachedOriginKey] = useState<string | null>(null);

  const originKey = getOriginKey(origin);
  const activeOrigin = origin && detachedOriginKey !== originKey ? origin : null;
  const deliveriesQuery = useReturnableDeliveries(activeOrigin, { enabled: isOpen && Boolean(activeOrigin) });

  const {
    returnItems,
    exchangeItems,
    addReturnItem,
    removeReturnItem,
    addExchangeItem,
    removeExchangeItem,
    clearAll,
    creditUsd,
    creditVes,
    newPurchaseUsd,
    newPurchaseVes,
    differenceUsd,
    differenceVes,
    returnType,
  } = usePendingReturn(exchangeRate.isReady ? exchangeRate.value : undefined);
  const summary: ReturnSummary = {
    returnType,
    creditUsd,
    creditVes,
    newPurchaseUsd,
    newPurchaseVes,
    differenceUsd,
    differenceVes,
  };

  const handleSubmissionSuccess = () => {
    setIsConfirmDialogOpen(false);
    setNotes("");
    setActiveTab("return");
    setDetachedOriginKey(null);
    onOpenChange(false);
  };

  const { submitReturn, isSubmissionPending, resetPendingRequest } = useSubmitReturn({
    returnItems,
    exchangeItems,
    returnType: summary.returnType,
    currentExchangeRate: exchangeRate.value,
    notes,
    clearAll,
    onSuccess: handleSubmissionSuccess,
  });

  const handleModalOpenChange = (isCurrentlyOpen: boolean) => {
    if (!isCurrentlyOpen) {
      resetPendingRequest();
      clearAll();
      setNotes("");
      setActiveTab("return");
      setDetachedOriginKey(null);
    }
    onOpenChange(isCurrentlyOpen);
  };

  const stagedQuantitiesByOriginId = new Map<string, number>();
  for (const item of returnItems) {
    if (!item.originTransactionId) continue;
    stagedQuantitiesByOriginId.set(
      item.originTransactionId,
      (stagedQuantitiesByOriginId.get(item.originTransactionId) ?? 0) + item.quantity,
    );
  }

  const permissionBlockedReason = getReturnPermissionBlock(summary, { canOperate, canRefund });

  const keyboardShortcuts = [
    {
      key: "d",
      altKey: true,
      onTrigger: () => setActiveTab("return"),
    },
    {
      key: "c",
      altKey: true,
      onTrigger: () => setActiveTab("exchange"),
    },
    {
      key: "enter",
      shiftKey: true,
      when: returnItems.length > 0 && !isConfirmDialogOpen && exchangeRate.isReady && !permissionBlockedReason,
      stopPropagation: true,
      onTrigger: () => setIsConfirmDialogOpen(true),
    },
  ];

  useModalKeyboardShortcuts({ enabled: isOpen, shortcuts: keyboardShortcuts });

  const buildPendingLine = <T extends { quantity: number; priceUsd: number }>(item: T) => {
    const totalUsd = multiplyUsdByQuantity(item.priceUsd, item.quantity);
    return {
      ...item,
      tempId: crypto.randomUUID(),
      totalUsd,
      totalVes: exchangeRate.isReady ? convertUsdToVes(totalUsd, exchangeRate.value) : 0,
    };
  };

  const handleAddReturnItem = (item: Omit<PendingReturnItem, "tempId" | "totalUsd" | "totalVes">) => {
    addReturnItem(buildPendingLine(item));
  };

  const handleAddExchangeItem = (item: Omit<PendingExchangeItem, "tempId" | "totalUsd" | "totalVes">) => {
    addExchangeItem(buildPendingLine(item));
  };

  return (
    <>
      <ResponsiveModal
        open={isOpen}
        onOpenChange={handleModalOpenChange}
        title="Devolución"
        description="Registra devoluciones o cambios de productos."
        dialogClassName="sm:max-w-4xl"
        avoidCloseFromOutsideClick
        avoidCloseFromEsc
        footer={
          <ReturnSummaryFooter
            hasReturnItems={returnItems.length > 0}
            summary={summary}
            exchangeRate={exchangeRate}
            permissionBlockedReason={permissionBlockedReason}
            isSubmissionPending={isSubmissionPending}
            notes={notes}
            onNotesChange={setNotes}
            onOpenConfirmDialog={() => setIsConfirmDialogOpen(true)}
          />
        }
      >
        <section className="flex flex-col gap-3 md:gap-4">
          <header className="-mx-4 -mt-3 md:-mx-6 md:-mt-6">
            <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as ReturnTabValue)} className="gap-0">
              <TabsList className="h-10 w-full rounded-none border-x-0 border-t-0 p-0">
                <TabsTrigger value="return" className="flex-1 gap-1.5 rounded-none" aria-keyshortcuts="Alt+D">
                  Entrada
                  {returnItems.length > 0 && (
                    <span className="bg-primary/10 text-primary rounded-full px-1.5 text-[10px] font-semibold tabular-nums">
                      {returnItems.length}
                    </span>
                  )}
                  <KbdGroup className="hidden md:flex">
                    <Kbd className="px-1 text-[9px]">Alt</Kbd>
                    <span className="text-[9px]">+</span>
                    <Kbd className="px-1 text-[9px]">D</Kbd>
                  </KbdGroup>
                </TabsTrigger>
                <TabsTrigger value="exchange" className="flex-1 gap-1.5 rounded-none" aria-keyshortcuts="Alt+C">
                  Salida
                  {exchangeItems.length > 0 && (
                    <span className="bg-primary/10 text-primary rounded-full px-1.5 text-[10px] font-semibold tabular-nums">
                      {exchangeItems.length}
                    </span>
                  )}
                  <KbdGroup className="hidden md:flex">
                    <Kbd className="px-1 text-[9px]">Alt</Kbd>
                    <span className="text-[9px]">+</span>
                    <Kbd className="px-1 text-[9px]">C</Kbd>
                  </KbdGroup>
                </TabsTrigger>
              </TabsList>

              <TabsContent value="return" className="px-4 pt-3 md:px-6 md:pt-4">
                {activeOrigin ? (
                  <OriginDeliveryForm
                    key={originKey}
                    origin={activeOrigin}
                    deliveries={deliveriesQuery.data ?? []}
                    isLoading={deliveriesQuery.isPending}
                    isError={deliveriesQuery.isError}
                    isFetching={deliveriesQuery.isFetching}
                    onRetry={() => void deliveriesQuery.refetch()}
                    exchangeRate={exchangeRate}
                    stagedQuantitiesByOriginId={stagedQuantitiesByOriginId}
                    onAddItem={handleAddReturnItem}
                    onDetachOrigin={() => setDetachedOriginKey(originKey)}
                  />
                ) : (
                  <ProductReturnForm exchangeRate={exchangeRate} onAddItem={handleAddReturnItem} />
                )}
              </TabsContent>

              <TabsContent value="exchange" className="px-4 pt-3 md:px-6 md:pt-4">
                <ProductReturnForm exchangeRate={exchangeRate} requireStock onAddItem={handleAddExchangeItem} />
              </TabsContent>
            </Tabs>
          </header>

          <article className="bg-card -mx-2 flex h-40 flex-col overflow-hidden rounded-md border md:h-56">
            <ReturnItemsPanel
              returnItems={returnItems}
              exchangeItems={exchangeItems}
              onRemoveReturnItem={removeReturnItem}
              onRemoveExchangeItem={removeExchangeItem}
            />
          </article>

          <aside
            role="note"
            aria-label="Guía para compras con Cashea"
            className="bg-muted/40 -mx-2 flex items-center justify-between gap-2 rounded-md border px-3 py-1.5 text-xs"
          >
            <div className="flex min-w-0 items-center gap-2">
              <CasheaLogoIcon className="size-4 shrink-0 rounded-[4px]" />
              <span className="text-foreground truncate font-medium">¿Compra con Cashea?</span>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    className="text-muted-foreground shrink-0"
                    aria-label="Ver cómo registrar devoluciones con Cashea"
                  >
                    <Info aria-hidden="true" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-72 space-y-1.5 py-2 leading-relaxed">
                  <p>
                    <strong>Orden pendiente:</strong> regístrala desde Cuentas por cobrar → Cashea para conservar
                    precios históricos, vincular o anular la orden y calcular la Inicial en caja.
                  </p>
                  <p>
                    <strong>Orden cobrada:</strong> registra aquí únicamente un cambio sin alterar la Orden Cashea.
                  </p>
                </TooltipContent>
              </Tooltip>
            </div>
            <Button
              type="button"
              variant="outline"
              size="xs"
              className="shrink-0"
              onClick={() => {
                handleModalOpenChange(false);
                void navigate({ to: "/receivables/cashea" });
              }}
            >
              Ir a Cashea
              <ArrowUpRight className="size-3" aria-hidden="true" />
            </Button>
          </aside>
        </section>
      </ResponsiveModal>

      <ConfirmReturnDialog
        isOpen={isConfirmDialogOpen}
        onOpenChange={setIsConfirmDialogOpen}
        returnItems={returnItems}
        exchangeItems={exchangeItems}
        summary={summary}
        exchangeRate={exchangeRate}
        permissionBlockedReason={permissionBlockedReason}
        isSubmissionPending={isSubmissionPending}
        notes={notes}
        onConfirmSubmit={submitReturn}
      />
    </>
  );
}
