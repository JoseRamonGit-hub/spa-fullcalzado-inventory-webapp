import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { ResponsiveModal } from "@/components/modals/shared/responsive-modal";
import { useModalExchangeRate } from "@/components/modals/shared/use-modal-exchange-rate";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { CasheaLogoIcon } from "@/features/cashea";
import { usePendingReturn } from "./hooks/use-pending-return";
import { useSubmitReturn } from "./hooks/use-submit-return";
import { ProductReturnForm } from "./components/product-return-form";
import { ReturnItemsPanel } from "./components/return-items-panel";
import { ReturnSummaryFooter } from "./components/return-summary-footer";
import { ConfirmReturnDialog } from "./components/confirm-return-dialog";
import type { PendingReturnItem, PendingExchangeItem, ReturnSummary } from "./types";
import { useModalKeyboardShortcuts } from "@/components/modals/shared/use-modal-keyboard-shortcuts";

type ReturnTabValue = "return" | "exchange";

type ReturnModalProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
};

export function ReturnModal({ isOpen, onOpenChange }: ReturnModalProps) {
  const navigate = useNavigate();
  const exchangeRate = useModalExchangeRate();

  const [activeTab, setActiveTab] = useState<ReturnTabValue>("return");
  const [isConfirmDialogOpen, setIsConfirmDialogOpen] = useState(false);
  const [notes, setNotes] = useState("");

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
  } = usePendingReturn();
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
    onOpenChange(false);
  };

  const { submitReturn, isSubmissionPending } = useSubmitReturn({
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
      clearAll();
      setNotes("");
      setActiveTab("return");
    }
    onOpenChange(isCurrentlyOpen);
  };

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
      when: returnItems.length > 0 && !isConfirmDialogOpen && exchangeRate.isReady,
      stopPropagation: true,
      onTrigger: () => setIsConfirmDialogOpen(true),
    },
  ];

  useModalKeyboardShortcuts({ enabled: isOpen, shortcuts: keyboardShortcuts });

  const handleAddReturnItem = (item: Omit<PendingReturnItem, "tempId" | "totalUsd" | "totalVes">) => {
    addReturnItem({
      ...item,
      tempId: crypto.randomUUID(),
      totalUsd: item.quantity * item.priceUsd,
      totalVes: item.quantity * item.priceVes,
    });
  };

  const handleAddExchangeItem = (item: Omit<PendingExchangeItem, "tempId" | "totalUsd" | "totalVes">) => {
    addExchangeItem({
      ...item,
      tempId: crypto.randomUUID(),
      totalUsd: item.quantity * item.priceUsd,
      totalVes: item.quantity * item.priceVes,
    });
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
                <ProductReturnForm exchangeRate={exchangeRate} onAddItem={handleAddReturnItem} />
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
            className="bg-muted/40 -mx-2 flex flex-wrap items-start justify-between gap-2.5 rounded-md border px-3 py-2 text-xs leading-snug"
          >
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <CasheaLogoIcon className="mt-0.5 size-4 shrink-0 rounded-[4px]" />
              <div className="text-muted-foreground min-w-0 space-y-0.5">
                <p className="text-foreground font-medium">¿Compra con Cashea?</p>
                <p>
                  <strong className="text-foreground font-medium">Orden pendiente:</strong> regístrala desde{" "}
                  <strong className="text-foreground font-medium">Cuentas por cobrar → Cashea</strong> para conservar
                  precios históricos, vincular o anular la orden y calcular la Inicial en caja.
                </p>
                <p>
                  <strong className="text-foreground font-medium">Orden cobrada:</strong> registra aquí únicamente un
                  cambio sin alterar la Orden Cashea.
                </p>
              </div>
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
        isSubmissionPending={isSubmissionPending}
        notes={notes}
        onConfirmSubmit={submitReturn}
      />
    </>
  );
}
