import { toast } from "sonner";
import { PasteSummary } from "@/components/icons/paste-summary";
import { Button } from "@/components/ui/button";
import type { CasheaOrderFormApi } from "../hooks/useCasheaOrderForm";

type PasteCasheaSummaryButtonProps = {
  orderForm: CasheaOrderFormApi;
  disabled?: boolean;
};

const LABEL = "Pegar resumen";
const CLIPBOARD_ERROR_MESSAGE = "No se pudo leer el portapapeles. Permite el acceso o escribe los datos a mano.";

export function PasteCasheaSummaryButton({ orderForm, disabled = false }: PasteCasheaSummaryButtonProps) {
  async function pasteSummary() {
    try {
      const filled = orderForm.fillFromSummary(await navigator.clipboard.readText());
      if (filled === 0) {
        toast.error("No se reconocieron datos. Copia el resumen de la orden en Cashea y vuelve a pegarlo.");
      } else {
        toast.success("Datos pegados. Revisa la orden.");
      }
    } catch {
      toast.error(CLIPBOARD_ERROR_MESSAGE);
    }
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="xs"
      disabled={disabled}
      onClick={pasteSummary}
      className="text-primary hover:bg-primary/10 hover:text-primary dark:hover:bg-primary/15 max-md:bg-primary/8 max-md:hover:bg-primary/14 max-md:active:bg-primary/15 max-md:dark:bg-primary/12 max-md:dark:hover:bg-primary/18 max-md:dark:active:bg-primary/20 h-7 gap-1.5 px-2 has-[>svg]:px-2"
    >
      <PasteSummary aria-hidden="true" className="size-3.5" />
      {LABEL}
    </Button>
  );
}
