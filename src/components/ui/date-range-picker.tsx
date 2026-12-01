import { useState, type ReactElement, type ReactNode } from "react";
import { parseISO } from "date-fns";
import { es } from "react-day-picker/locale";
import type { DateRange } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Calendar } from "@/components/ui/calendar";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { formatCalendarDateForBackend, formatCalendarDateString, formatDateForBackend } from "@/utils/formatters";

type CompleteRange = { from: Date; to: Date };
type DateRangePickerProps = {
  title: string;
  trigger: ReactElement;
  selected?: DateRange;
  today?: string;
  onApply: (range: CompleteRange) => void;
  review?: (range: DateRange | undefined) => { valid: boolean; summary: ReactNode };
};

const earliest = "1900-01-01";

export function DateRangePicker({
  title,
  trigger,
  selected,
  onApply,
  today = formatDateForBackend(new Date()),
  review,
}: DateRangePickerProps) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange>();
  const start = formatCalendarDateForBackend(draft?.from);
  const end = formatCalendarDateForBackend(draft?.to);
  const assessment = review?.(draft);
  const valid = start >= earliest && start <= end && end <= today && assessment?.valid !== false;

  function handleOpenChange(next: boolean) {
    if (next) setDraft(selected);
    setOpen(next);
  }
  function apply() {
    if (!valid || !draft?.from || !draft.to) return;
    onApply({ from: draft.from, to: draft.to });
    setOpen(false);
  }
  const footer = (
    <div className="flex flex-col gap-2 border-t px-4 py-3">
      {assessment?.summary}
      <div className="flex items-center justify-end gap-2">
        {(start || end) && (
          <Button
            variant="ghost"
            size="sm"
            className="mr-auto max-md:h-9"
            onClick={() => setDraft(undefined)}
            aria-label="Limpiar fechas"
          >
            Limpiar
          </Button>
        )}
        <Button variant="outline" size="sm" className="max-md:h-9" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
        <Button size="sm" className="max-md:h-9" disabled={!valid} onClick={apply}>
          Aplicar rango
        </Button>
      </div>
    </div>
  );

  if (isMobile)
    return (
      <Drawer open={open} onOpenChange={handleOpenChange} repositionInputs={false}>
        <DrawerTrigger asChild>{trigger}</DrawerTrigger>
        <DrawerContent>
          <div className="min-h-0 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
            <DrawerHeader className="text-left">
              <DrawerTitle>{title}</DrawerTitle>
              <DrawerDescription className="sr-only">Elige el inicio y el fin del período.</DrawerDescription>
            </DrawerHeader>
            <div className="grid gap-3 px-4 pb-4 min-[360px]:grid-cols-2">
              <label className="min-w-0 text-sm font-medium">
                Inicio
                <Input
                  type="date"
                  className="mt-1 min-w-0 tabular-nums dark:[color-scheme:dark]"
                  min={earliest}
                  max={today}
                  value={start}
                  onChange={(event) => {
                    const value = event.target.value;
                    setDraft({
                      from: value ? parseISO(value) : undefined,
                      to: end && end >= value ? draft?.to : undefined,
                    });
                  }}
                />
              </label>
              <label className="min-w-0 text-sm font-medium">
                Fin
                <Input
                  type="date"
                  className="mt-1 min-w-0 tabular-nums dark:[color-scheme:dark]"
                  min={start || earliest}
                  max={today}
                  value={end}
                  onChange={(event) =>
                    setDraft({ from: draft?.from, to: event.target.value ? parseISO(event.target.value) : undefined })
                  }
                />
              </label>
            </div>
            {footer}
          </div>
        </DrawerContent>
      </Drawer>
    );

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        className="max-h-[var(--radix-popover-content-available-height)] w-auto overflow-y-auto p-0"
        align="end"
      >
        <PopoverHeader className="gap-2 border-b px-3 py-2 text-left">
          <PopoverTitle>{title}</PopoverTitle>
          <DraftRangeValues
            range={draft}
            onEditStart={() => setDraft(undefined)}
            onEditEnd={() => setDraft({ from: draft?.from })}
          />
        </PopoverHeader>
        <Calendar
          mode="range"
          selected={draft}
          onSelect={setDraft}
          resetOnSelect
          required
          defaultMonth={draft?.from ?? draft?.to ?? parseISO(today)}
          numberOfMonths={2}
          captionLayout="dropdown"
          startMonth={parseISO(earliest)}
          endMonth={parseISO(today)}
          disabled={{ before: parseISO(earliest), after: parseISO(today) }}
          locale={es}
          showOutsideDays={false}
          className="py-2 [&_.rdp-month]:gap-2 [&_.rdp-week]:mt-1"
        />
        {footer}
      </PopoverContent>
    </Popover>
  );
}

function DraftRangeValues({
  range,
  onEditStart,
  onEditEnd,
}: {
  range: DateRange | undefined;
  onEditStart: () => void;
  onEditEnd: () => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2" role="group" aria-label="Fechas del rango personalizado">
      <DraftDateValue label="Inicio" value={range?.from} isActive={!range?.from} onEdit={onEditStart} />
      <DraftDateValue
        label="Fin"
        value={range?.to}
        isActive={Boolean(range?.from && !range?.to)}
        disabled={!range?.from}
        onEdit={onEditEnd}
      />
    </div>
  );
}

function DraftDateValue({
  label,
  value,
  isActive,
  disabled = false,
  onEdit,
}: {
  label: string;
  value: Date | undefined;
  isActive: boolean;
  disabled?: boolean;
  onEdit: () => void;
}) {
  const formattedValue = value ? formatCalendarDateString(formatCalendarDateForBackend(value)) : "Por elegir";

  return (
    <button
      type="button"
      aria-label={
        value
          ? `Editar fecha de ${label.toLocaleLowerCase("es-VE")}: ${formattedValue}`
          : `Elegir fecha de ${label.toLocaleLowerCase("es-VE")}`
      }
      aria-pressed={isActive}
      disabled={disabled}
      onClick={onEdit}
      className={cn(
        "bg-muted/45 flex min-w-0 flex-col gap-1 rounded-md border px-3 py-1 text-left transition-colors outline-none [@media(pointer:coarse)]:py-2",
        "hover:bg-muted focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        "disabled:pointer-events-none disabled:opacity-55",
        isActive && "border-primary ring-primary/15 ring-2",
      )}
    >
      <span className="text-muted-foreground text-[11px] leading-none font-medium">{label}</span>
      <span className={cn("w-full truncate text-sm font-medium tabular-nums", !value && "text-muted-foreground")}>
        {formattedValue}
      </span>
    </button>
  );
}
