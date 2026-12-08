import { useId, useState, type ReactElement, type ReactNode } from "react";
import { es } from "react-day-picker/locale";
import type { DateRange } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { filterToggleItemClassName } from "@/components/ui/filter-control";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import {
  formatCalendarDateForBackend,
  formatCalendarDateString,
  formatDateForBackend,
  getCalendarRangeDays,
  parseCalendarDate,
} from "@/utils/formatters";

function parseDate(value: string): Date {
  const parsed = parseCalendarDate(value);
  if (parsed) return parsed;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  return new Date(value);
}

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function subDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - days);
}

function subMonths(date: Date, months: number): Date {
  return new Date(date.getFullYear(), date.getMonth() - months, 1);
}

export type CompleteDateRange = {
  from: Date;
  to: Date;
};

export type DateRangeReview = {
  valid: boolean;
  summary: ReactNode;
};

export type DateRangePickerProps = {
  title: string;
  trigger: ReactElement;
  selected?: DateRange;
  today?: string;
  disabled?: boolean;
  showPresets?: boolean;
  onApply: (range: CompleteDateRange) => void;
  review?: (range: DateRange | undefined) => DateRangeReview;
};

const EARLIEST_DATE = "2015-01-01";
const EARLIEST_MONTH = parseDate(EARLIEST_DATE);

type QuickPresetId = "today" | "yesterday" | "last-7-days" | "this-month";

type QuickPreset = {
  id: QuickPresetId;
  label: string;
  range: CompleteDateRange;
};

function buildQuickPresets(todayDate: Date): QuickPreset[] {
  return [
    { id: "today", label: "Hoy", range: { from: todayDate, to: todayDate } },
    { id: "yesterday", label: "Ayer", range: { from: subDays(todayDate, 1), to: subDays(todayDate, 1) } },
    { id: "last-7-days", label: "Últimos 7 días", range: { from: subDays(todayDate, 6), to: todayDate } },
    { id: "this-month", label: "Este mes", range: { from: startOfMonth(todayDate), to: todayDate } },
  ];
}

function getDisplayMonth(range: DateRange | undefined, todayDate: Date): Date {
  const anchor = range?.from ?? range?.to;
  const previousOfToday = startOfMonth(subMonths(todayDate, 1));
  if (!anchor) return previousOfToday;

  const isAnchorInCurrentMonth =
    anchor.getFullYear() === todayDate.getFullYear() && anchor.getMonth() === todayDate.getMonth();
  return isAnchorInCurrentMonth ? previousOfToday : startOfMonth(anchor);
}

function getDraftValidationError(start: string, end: string, today: string): string | null {
  if (start && end && end < start) return "La fecha de fin no puede ser anterior al inicio.";
  if ((start && start > today) || (end && end > today)) return "El rango no puede incluir fechas futuras.";
  if ((start && start < EARLIEST_DATE) || (end && end < EARLIEST_DATE)) {
    return "La fecha elegida está fuera del rango permitido.";
  }
  return null;
}

function handlePopoverAutoFocus(event: Event) {
  event.preventDefault();
  if (event.currentTarget instanceof HTMLElement) {
    event.currentTarget.focus();
  }
}

export function DateRangePicker({
  title,
  trigger,
  selected,
  onApply,
  today = formatDateForBackend(new Date()),
  disabled = false,
  showPresets = false,
  review,
}: DateRangePickerProps) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange>();
  const todayDate = parseDate(today);
  const [displayMonth, setDisplayMonth] = useState<Date>(() => getDisplayMonth(selected, todayDate));
  const startInputId = useId();
  const endInputId = useId();

  const presets = showPresets ? buildQuickPresets(todayDate) : [];
  const start = formatCalendarDateForBackend(draft?.from);
  const end = formatCalendarDateForBackend(draft?.to);
  const effectiveEnd = end || start;
  const effectiveRange: DateRange | undefined = draft?.from
    ? { from: draft.from, to: draft.to ?? draft.from }
    : undefined;

  const assessment = review?.(effectiveRange);
  const validationError = getDraftValidationError(start, end, today);
  const valid = Boolean(start) && !validationError && assessment?.valid !== false;
  const hasStartError = Boolean(start && (start > today || start < EARLIEST_DATE));
  const hasEndError = Boolean(end && (end < start || end > today || end < EARLIEST_DATE));

  function handleOpenChange(next: boolean) {
    if (disabled && next) return;
    if (next) {
      setDraft(selected);
      setDisplayMonth(getDisplayMonth(selected, todayDate));
    }
    setOpen(next);
  }

  function handleApply() {
    if (!valid || !draft?.from) return;
    onApply({ from: draft.from, to: draft.to ?? draft.from });
    setOpen(false);
  }

  function handleSelectPreset(preset: QuickPreset) {
    setDraft(preset.range);
    setDisplayMonth(getDisplayMonth(preset.range, todayDate));
  }

  const summary = renderRangeSummary({
    review,
    assessment,
    validationError,
    start,
    effectiveEnd,
    valid,
  });

  const footer = (
    <div className="flex flex-col gap-2 border-t px-3.5 py-2.5 max-md:px-4 max-md:py-3">
      {summary}
      <div className="flex items-center justify-end gap-2">
        {(start || end) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mr-auto max-md:h-10"
            onClick={() => setDraft(undefined)}
            aria-label="Limpiar fechas"
          >
            Limpiar
          </Button>
        )}
        <Button type="button" variant="outline" size="sm" className="max-md:h-10" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
        <Button type="button" size="sm" className="max-md:h-10" disabled={!valid} onClick={handleApply}>
          Aplicar rango
        </Button>
      </div>
    </div>
  );

  if (isMobile)
    return (
      <Drawer open={disabled ? false : open} onOpenChange={handleOpenChange} repositionInputs={false}>
        <DrawerTrigger asChild>{trigger}</DrawerTrigger>
        <DrawerContent>
          <div className="min-h-0 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
            <DrawerHeader className="gap-1 text-left!">
              <DrawerTitle>{title}</DrawerTitle>
              <DrawerDescription className="text-xs">
                Elige una fecha o un rango. Si dejas el fin vacío, se filtrará solo el día de inicio.
              </DrawerDescription>
            </DrawerHeader>
            {presets.length > 0 ? (
              <div className="px-4 pb-3">
                <QuickPresetsBar
                  presets={presets}
                  start={start}
                  effectiveEnd={effectiveEnd}
                  onSelect={handleSelectPreset}
                />
              </div>
            ) : null}
            <FieldGroup className="grid gap-3 px-4 pb-4 min-[360px]:grid-cols-2">
              <Field data-invalid={hasStartError || undefined} className="min-w-0 gap-1.5">
                <div className="flex h-4 items-baseline">
                  <FieldLabel htmlFor={startInputId} className="leading-none">
                    Inicio
                  </FieldLabel>
                </div>
                <Input
                  id={startInputId}
                  type="date"
                  aria-invalid={hasStartError || undefined}
                  className="h-10 min-w-0 tabular-nums dark:[color-scheme:dark]"
                  min={EARLIEST_DATE}
                  max={today}
                  value={start}
                  onChange={(event) => {
                    const value = event.target.value;
                    setDraft({
                      from: value ? parseDate(value) : undefined,
                      to: end && value && end >= value ? draft?.to : undefined,
                    });
                  }}
                />
              </Field>
              <Field data-invalid={hasEndError || undefined} className="min-w-0 gap-1.5">
                <div className="flex h-4 items-baseline justify-between gap-2">
                  <FieldLabel htmlFor={endInputId} className="leading-none">
                    Fin
                  </FieldLabel>
                  <span className="text-muted-foreground text-xs leading-none">Opcional</span>
                </div>
                <Input
                  id={endInputId}
                  type="date"
                  aria-invalid={hasEndError || undefined}
                  className="h-10 min-w-0 tabular-nums dark:[color-scheme:dark]"
                  min={start || EARLIEST_DATE}
                  max={today}
                  value={end}
                  onChange={(event) =>
                    setDraft({ from: draft?.from, to: event.target.value ? parseDate(event.target.value) : undefined })
                  }
                />
              </Field>
            </FieldGroup>
            {footer}
          </div>
        </DrawerContent>
      </Drawer>
    );

  return (
    <Popover open={disabled ? false : open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        className="max-h-(--radix-popover-content-available-height) w-auto overflow-y-auto p-0"
        align="end"
        sideOffset={6}
        onOpenAutoFocus={handlePopoverAutoFocus}
      >
        <PopoverHeader className="gap-2 border-b px-3.5 py-2.5 text-left">
          <PopoverTitle className="font-heading text-sm font-semibold">{title}</PopoverTitle>
          {presets.length > 0 ? (
            <QuickPresetsBar
              presets={presets}
              start={start}
              effectiveEnd={effectiveEnd}
              onSelect={handleSelectPreset}
            />
          ) : null}
        </PopoverHeader>
        <Calendar
          mode="range"
          selected={draft}
          onSelect={setDraft}
          resetOnSelect
          required
          month={displayMonth}
          onMonthChange={setDisplayMonth}
          numberOfMonths={2}
          captionLayout="dropdown"
          startMonth={EARLIEST_MONTH}
          endMonth={todayDate}
          disabled={{ before: EARLIEST_MONTH, after: todayDate }}
          locale={es}
          showOutsideDays={false}
          className="px-3.5 py-2.5 [&_.rdp-month]:gap-2 [&_.rdp-week]:mt-1"
        />
        {footer}
      </PopoverContent>
    </Popover>
  );
}

function renderRangeSummary({
  review,
  assessment,
  validationError,
  start,
  effectiveEnd,
  valid,
}: {
  review: DateRangePickerProps["review"];
  assessment: DateRangeReview | undefined;
  validationError: string | null;
  start: string;
  effectiveEnd: string;
  valid: boolean;
}): ReactNode {
  if (review) return assessment?.summary;
  if (validationError) return <FieldError className="text-xs">{validationError}</FieldError>;
  if (!start || !valid) return null;

  const days = getCalendarRangeDays(start, effectiveEnd);
  const rangeLabel =
    days === 1
      ? `1 día · ${formatCalendarDateString(start)}`
      : `${days} días · ${formatCalendarDateString(start)} – ${formatCalendarDateString(effectiveEnd)}`;

  return (
    <p className="text-muted-foreground text-xs tabular-nums" aria-live="polite">
      {rangeLabel}
    </p>
  );
}

type QuickPresetsBarProps = {
  presets: readonly QuickPreset[];
  start: string;
  effectiveEnd: string;
  onSelect: (preset: QuickPreset) => void;
};

function QuickPresetsBar({ presets, start, effectiveEnd, onSelect }: QuickPresetsBarProps) {
  const activePreset = start
    ? presets.find(
        (preset) =>
          formatCalendarDateForBackend(preset.range.from) === start &&
          formatCalendarDateForBackend(preset.range.to) === effectiveEnd,
      )
    : undefined;

  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      spacing={1.5}
      value={activePreset?.id ?? ""}
      onValueChange={(value) => {
        const preset = presets.find((item) => item.id === value);
        if (preset) onSelect(preset);
      }}
      aria-label="Períodos rápidos"
      className="flex-wrap"
    >
      {presets.map((preset) => (
        <ToggleGroupItem
          key={preset.id}
          value={preset.id}
          className={cn(filterToggleItemClassName, "h-7 px-2.5 max-md:h-9 max-md:px-3")}
        >
          {preset.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
