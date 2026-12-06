import { useState } from "react";
import { useStore } from "@tanstack/react-form";
import { Lock, LockOpen } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { CasheaLogoIcon } from "@/features/cashea/components/cashea-logo-icon";
import { useUpdateCasheaSettings } from "@/features/cashea/hooks/useCasheaMutations";
import { useCasheaSettings } from "@/features/cashea/hooks/useCasheaQueries";
import { useAppForm } from "@/hooks/form";
import { getBusinessRuleErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";
import type { CasheaSettings, CasheaSettingsUpdate } from "@/types";
import { formatPercent } from "@/utils/formatters";
import { validateOnBlur } from "@/utils/form-validators";
import { fromCents, parseDecimalAmount } from "@/utils/money";
import { SettingsGroup, SettingsGroupFooter, SettingsRow } from "./settings-group";

const SAVE_ERROR_MESSAGE = "No se pudo guardar las tasas de Cashea. Revisa la conexión e intenta de nuevo.";

const GROUP_TITLE = "Tasas de Cashea";
const GROUP_ICON = <CasheaLogoIcon className="shadow-sm" />;
const FEE_ROWS = [
  { name: "serviceFeePct", label: "Servicios prestados", description: "Sobre el total de la orden" },
  { name: "advanceFeePct", label: "Descuento sobre el monto financiado", description: "Se descuenta del desembolso" },
  { name: "ivaPct", label: "IVA sobre servicios prestados", description: "Se suma al importe de servicios prestados" },
  {
    name: "islrPct",
    label: "ISLR retenido por el aliado",
    description: "Se calcula sobre los servicios antes del IVA y reduce el importe que cobra Cashea",
  },
] as const satisfies readonly { name: keyof CasheaSettings; label: string; description: string }[];

const PCT_INPUT_PROPS = {
  hideLabel: true,
  hideErrorMessage: true,
  compact: true,
  rightAddon: "%",
  inputMode: "decimal",
  autoComplete: "off",
  className: "font-medium tabular-nums",
} as const;

function parseFeePct(value: string): { pct: number } | { error: string } {
  const parsed = parseDecimalAmount(value, { invalid: "Porcentaje inválido" });
  if ("error" in parsed) return parsed;
  if (parsed.cents < 0 || parsed.cents > 10000) return { error: "Debe estar entre 0 y 100" };
  return { pct: fromCents(parsed.cents) };
}

type CasheaSettingsDraft = Record<keyof CasheaSettings, string> & {
  applyToPending: boolean;
};

function toSettingsUpdate({ serviceFeePct, advanceFeePct, ivaPct, islrPct, applyToPending }: CasheaSettingsDraft) {
  const service = parseFeePct(serviceFeePct);
  const advance = parseFeePct(advanceFeePct);
  const iva = parseFeePct(ivaPct);
  const islr = parseFeePct(islrPct);
  if ("error" in service || "error" in advance || "error" in iva || "error" in islr) return null;
  return {
    serviceFeePct: service.pct,
    advanceFeePct: advance.pct,
    ivaPct: iva.pct,
    islrPct: islr.pct,
    applyToPending,
  } satisfies CasheaSettingsUpdate;
}

const feePctFieldOptions = {
  validators: {
    onChange: ({ value }: { value: string }) => {
      const parsed = parseFeePct(value);
      return "error" in parsed ? parsed.error : undefined;
    },
  },
  listeners: { onBlur: validateOnBlur },
};

export function CasheaSettingsSection() {
  const businessId = useBusinessStore((state) => state.activeBusinessId);
  const { data: settings, isError, isFetching, refetch } = useCasheaSettings();

  if (isError && !settings) {
    return (
      <SettingsGroup title={GROUP_TITLE} icon={GROUP_ICON}>
        <div
          role="alert"
          className="text-muted-foreground flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
        >
          <span>No pudimos cargar las tasas de Cashea.</span>
          <Button type="button" variant="outline" size="sm" disabled={isFetching} onClick={() => void refetch()}>
            Reintentar
          </Button>
        </div>
      </SettingsGroup>
    );
  }

  if (!settings) {
    return (
      <SettingsGroup title={GROUP_TITLE} icon={GROUP_ICON}>
        {FEE_ROWS.map(({ name, label, description }) => (
          <SettingsRow key={name} label={label} description={description}>
            <Skeleton className="h-5 w-10" />
          </SettingsRow>
        ))}
      </SettingsGroup>
    );
  }

  // La clave vuelve a bloquear y a llenar el formulario con lo guardado o al cambiar de negocio.
  return (
    <CasheaSettingsForm
      key={[businessId, ...FEE_ROWS.map(({ name }) => settings[name])].join(":")}
      settings={settings}
    />
  );
}

function CasheaSettingsForm({ settings }: { settings: CasheaSettings }) {
  const [isUnlocked, setIsUnlocked] = useState(false);
  const updateSettings = useUpdateCasheaSettings();
  const defaultValues: CasheaSettingsDraft = {
    serviceFeePct: String(settings.serviceFeePct),
    advanceFeePct: String(settings.advanceFeePct),
    ivaPct: String(settings.ivaPct),
    islrPct: String(settings.islrPct),
    applyToPending: false,
  };
  const form = useAppForm({
    defaultValues,
    onSubmit: ({ value }) => {
      const update = toSettingsUpdate(value);
      if (!update) return;
      updateSettings.mutate(update, {
        onSuccess: (recalculated) => {
          setIsUnlocked(false);
          toast.success(
            update.applyToPending
              ? `Tasas de Cashea guardadas. Órdenes pendientes recalculadas: ${recalculated}`
              : "Tasas de Cashea guardadas",
          );
        },
        onError: (error) => toast.error(getBusinessRuleErrorMessage(error, SAVE_ERROR_MESSAGE)),
      });
    },
  });

  const update = toSettingsUpdate(useStore(form.store, (state) => state.values));
  const hasChanges =
    !!update && (update.applyToPending || FEE_ROWS.some(({ name }) => update[name] !== settings[name]));

  const lock = () => {
    form.reset();
    setIsUnlocked(false);
  };

  const lockLabel = isUnlocked ? "Bloquear sin guardar" : "Desbloquear para editar";
  const lockButton = (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={lockLabel}
          aria-pressed={isUnlocked}
          disabled={updateSettings.isPending}
          onClick={isUnlocked ? lock : () => setIsUnlocked(true)}
          className={cn(isUnlocked ? "text-primary" : "text-muted-foreground")}
        >
          {isUnlocked ? <LockOpen /> : <Lock />}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="left">{lockLabel}</TooltipContent>
    </Tooltip>
  );

  const footer = isUnlocked && (
    <SettingsGroupFooter>
      <form.Field name="applyToPending">
        {(field) => (
          <Field orientation="horizontal" className="w-auto">
            <Checkbox
              id={field.name}
              checked={field.state.value}
              onCheckedChange={(checked) => field.handleChange(checked === true)}
            />
            <FieldLabel htmlFor={field.name} className="font-normal">
              Aplicar también a las órdenes Pendientes
            </FieldLabel>
          </Field>
        )}
      </form.Field>
      <div className="flex items-center gap-2 self-end sm:self-auto">
        <Button type="button" variant="ghost" onClick={lock}>
          Cancelar
        </Button>
        <Button type="submit" disabled={!hasChanges}>
          {updateSettings.isPending ? "Guardando..." : "Guardar"}
        </Button>
      </div>
    </SettingsGroupFooter>
  );

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <fieldset disabled={updateSettings.isPending}>
        <SettingsGroup title={GROUP_TITLE} icon={GROUP_ICON} action={lockButton} footer={footer}>
          {FEE_ROWS.map(({ name, label, description }) => (
            <SettingsRow key={name} label={label} description={description}>
              {isUnlocked ? (
                <div className="w-28">
                  <form.AppField name={name} {...feePctFieldOptions}>
                    {(field) => (
                      <field.TextFieldGroup label={label} autoFocus={name === "serviceFeePct"} {...PCT_INPUT_PROPS} />
                    )}
                  </form.AppField>
                </div>
              ) : (
                <FeeValue pct={settings[name]} />
              )}
            </SettingsRow>
          ))}
        </SettingsGroup>
      </fieldset>
    </form>
  );
}

function FeeValue({ pct }: { pct: number }) {
  return <span className="text-sm font-medium tabular-nums">{formatPercent(pct)}</span>;
}
