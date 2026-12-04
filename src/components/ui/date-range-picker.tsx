import { memo, useCallback, useId, useMemo, useState, type ReactElement, type ReactNode } from "react";
import { parseISO, startOfMonth, subDays, subMonths } from "date-fns";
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
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import {
  formatCalendarDateForBackend,
  formatCalendarDateString,
  formatDateForBackend,
  getCalendarRangeDays,
} from "@/utils/formatters";

type CompleteRange = { from: Date; to: Date };

type DateRangePickerProps = {
  title: string;
  trigger: ReactElement;
  selected?: DateRange;
  today?: string;
  disabled?: boolean;
  /** Muestra accesos rápidos (Hoy, Ayer, Últimos 7 días, Este mes) dentro del selector. */
  showPresets?: boolean;
  onApply: (range: CompleteRange) => void;
  review?: (range: DateRange | undefined) => { valid: boolean; summary: ReactNode };
};

const EARLIEST_DATE = "2015-01-01";
const EARLIEST_MONTH = parseISO(EARLIEST_DATE);
const CALENDAR_CLASS_NAME = "px-3.5 py-2.5 [&_.rdp-month]:gap-2 [&_.rdp-week]:mt-1";

type QuickPreset = {
  id: string;
  label: string;
  range: CompleteRange;
  fromKey: string;
  toKey: string;
};

function buildQuickPresets(todayDate: Date): QuickPreset[] {
  const yesterday = subDays(todayDate, 1);
  const last7Start = subDays(todayDate, 6);
  const monthStart = startOfMonth(todayDate);

  const items: Array<{ id: string; label: string; range: CompleteRange }> = [
    { id: "today", label: "Hoy", range: { from: todayDate, to: todayDate } },
    { id: "yesterday", label: "Ayer", range: { from: yesterday, to: yesterday } },
    { id: "last-7-days", label: "Últimos 7 días", range: { from: last7Start, to: todayDate } },
    { id: "this-month", label: "Este mes", range: { from: monthStart, to: todayDate } },
  ];

  return items.map((item) => ({
    ...item,
    fromKey: formatCalendarDateForBackend(item.range.from),
    toKey: formatCalendarDateForBackend(item.range.to),
  }));
}

function getDisplayMonth(range: DateRange | undefined, todayDate: Date): Date {
  const anchor = range?.from ?? range?.to;
  const previousOfToday = startOfMonth(subMonths(todayDate, 1));
  if (!anchor) return previousOfToday;

  const isAnchorInCurrentMonth =
    anchor.getFullYear() === todayDate.getFullYear() && anchor.getMonth() === todayDate.getMonth();
  return isAnchorInCurrentMonth ? previousOfToday : startOfMonth(anchor);
}

function handlePopoverAutoFocus(event: Event) {
  event.preventDefault();
  (event.currentTarget as HTMLElement).focus();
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
  const todayDate = useMemo(() => parseISO(today), [today]);
  const disabledDays = useMemo(() => ({ before: EARLIEST_MONTH, after: todayDate }), [todayDate]);
  const [displayMonth, setDisplayMonth] = useState<Date>(() => getDisplayMonth(selected, todayDate));
  const startInputId = useId();
  const endInputId = useId();

  const presets = useMemo(() => (showPresets ? buildQuickPresets(todayDate) : []), [showPresets, todayDate]);

  const start = formatCalendarDateForBackend(draft?.from);
  const end = formatCalendarDateForBackend(draft?.to);
  const effectiveEnd = end || start;
  const effectiveRange: DateRange | undefined = draft?.from
    ? { from: draft.from, to: draft.to ?? draft.from }
    : undefined;
  const assessment = review?.(effectiveRange);

  const hasInvalidOrder = Boolean(start && end && end < start);
  const hasFutureDate = Boolean((start && start > today) || (end && end > today));
  const hasTooEarlyDate = Boolean((start && start < EARLIEST_DATE) || (end && end < EARLIEST_DATE));
  const validationError = hasInvalidOrder
    ? "La fecha de fin no puede ser anterior al inicio."
    : hasFutureDate
      ? "El rango no puede incluir fechas futuras."
      : hasTooEarlyDate
        ? "La fecha elegida está fuera del rango permitido."
        : null;

  const valid = Boolean(start) && !validationError && assessment?.valid !== false;

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (disabled && next) return;
      if (next) {
        setDraft(selected);
        setDisplayMonth(getDisplayMonth(selected, todayDate));
      }
      setOpen(next);
    },
    [disabled, selected, todayDate],
  );

  const handleClose = useCallback(() => setOpen(false), []);
  const handleClear = useCallback(() => setDraft(undefined), []);

  const handleApply = useCallback(() => {
    if (!valid || !draft?.from) return;
    onApply({ from: draft.from, to: draft.to ?? draft.from });
    setOpen(false);
  }, [draft, onApply, valid]);

  const handleSelectPreset = useCallback(
    (preset: QuickPreset) => {
      setDraft(preset.range);
      setDisplayMonth(getDisplayMonth(preset.range, todayDate));
    },
    [todayDate],
  );

  const summaryNode = useMemo(() => {
    if (review) return assessment?.summary;
    if (validationError) {
      return (
        <p className="text-destructive text-xs" role="alert">
          {validationError}
        </p>
      );
    }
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
  }, [assessment?.summary, effectiveEnd, review, start, valid, validationError]);

  if (isMobile)
    return (
      <Drawer open={disabled ? false : open} onOpenChange={handleOpenChange} repositionInputs={false}>
        <DrawerTrigger asChild>{trigger}</DrawerTrigger>
        <DrawerContent>
          <div className="min-h-0 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
            <DrawerHeader className="gap-1 group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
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
            <div className="grid gap-3 px-4 pb-4 min-[360px]:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-1.5">
                <div className="flex h-4 items-baseline">
                  <label htmlFor={startInputId} className="text-sm leading-none font-medium">
                    Inicio
                  </label>
                </div>
                <Input
                  id={startInputId}
                  type="date"
                  className="h-10 min-w-0 tabular-nums dark:[color-scheme:dark]"
                  min={EARLIEST_DATE}
                  max={today}
                  value={start}
                  onChange={(event) => {
                    const value = event.target.value;
                    setDraft({
                      from: value ? parseISO(value) : undefined,
                      to: end && value && end >= value ? draft?.to : undefined,
                    });
                  }}
                />
              </div>
              <div className="flex min-w-0 flex-col gap-1.5">
                <div className="flex h-4 items-baseline justify-between gap-2">
                  <label htmlFor={endInputId} className="text-sm leading-none font-medium">
                    Fin
                  </label>
                  <span className="text-muted-foreground text-xs leading-none">Opcional</span>
                </div>
                <Input
                  id={endInputId}
                  type="date"
                  className="h-10 min-w-0 tabular-nums dark:[color-scheme:dark]"
                  min={start || EARLIEST_DATE}
                  max={today}
                  value={end}
                  onChange={(event) =>
                    setDraft({ from: draft?.from, to: event.target.value ? parseISO(event.target.value) : undefined })
                  }
                />
              </div>
            </div>
            <RangePickerFooter
              summary={summaryNode}
              hasValue={Boolean(start || end)}
              valid={valid}
              onClear={handleClear}
              onCancel={handleClose}
              onApply={handleApply}
            />
          </div>
        </DrawerContent>
      </Drawer>
    );

  return (
    <Popover open={disabled ? false : open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="end" sideOffset={6} onOpenAutoFocus={handlePopoverAutoFocus}>
        <DesktopRangePanel
          title={title}
          presets={presets}
          start={start}
          end={end}
          effectiveEnd={effectiveEnd}
          draft={draft}
          displayMonth={displayMonth}
          todayDate={todayDate}
          disabledDays={disabledDays}
          summary={summaryNode}
          valid={valid}
          onSelectDraft={setDraft}
          onMonthChange={setDisplayMonth}
          onSelectPreset={handleSelectPreset}
          onClear={handleClear}
          onCancel={handleClose}
          onApply={handleApply}
        />
      </PopoverContent>
    </Popover>
  );
}

type DesktopRangePanelProps = {
  title: string;
  presets: readonly QuickPreset[];
  start: string;
  end: string;
  effectiveEnd: string;
  draft: DateRange | undefined;
  displayMonth: Date;
  todayDate: Date;
  disabledDays: { before: Date; after: Date };
  summary: ReactNode;
  valid: boolean;
  onSelectDraft: (range: DateRange | undefined) => void;
  onMonthChange: (month: Date) => void;
  onSelectPreset: (preset: QuickPreset) => void;
  onClear: () => void;
  onCancel: () => void;
  onApply: () => void;
};

/** Memorizado para evitar re-renders del calendario mientras el Popover ejecuta su animación de cierre. */
const DesktopRangePanel = memo(function DesktopRangePanel({
  title,
  presets,
  start,
  end,
  effectiveEnd,
  draft,
  displayMonth,
  todayDate,
  disabledDays,
  summary,
  valid,
  onSelectDraft,
  onMonthChange,
  onSelectPreset,
  onClear,
  onCancel,
  onApply,
}: DesktopRangePanelProps) {
  return (
    <>
      <PopoverHeader className="gap-2 border-b px-3.5 py-2.5 text-left">
        <PopoverTitle className="font-heading text-sm font-semibold">{title}</PopoverTitle>
        {presets.length > 0 ? (
          <QuickPresetsBar presets={presets} start={start} effectiveEnd={effectiveEnd} onSelect={onSelectPreset} />
        ) : null}
      </PopoverHeader>
      <Calendar
        mode="range"
        selected={draft}
        onSelect={onSelectDraft}
        resetOnSelect
        required
        month={displayMonth}
        onMonthChange={onMonthChange}
        numberOfMonths={2}
        captionLayout="dropdown"
        startMonth={EARLIEST_MONTH}
        endMonth={todayDate}
        disabled={disabledDays}
        locale={es}
        showOutsideDays={false}
        className={CALENDAR_CLASS_NAME}
      />
      <RangePickerFooter
        summary={summary}
        hasValue={Boolean(start || end)}
        valid={valid}
        onClear={onClear}
        onCancel={onCancel}
        onApply={onApply}
      />
    </>
  );
});

function QuickPresetsBar({
  presets,
  start,
  effectiveEnd,
  onSelect,
}: {
  presets: readonly QuickPreset[];
  start: string;
  effectiveEnd: string;
  onSelect: (preset: QuickPreset) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Períodos rápidos">
      {presets.map((preset) => {
        const isActive = Boolean(start) && start === preset.fromKey && effectiveEnd === preset.toKey;
        return (
          <Button
            key={preset.id}
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={isActive}
            onClick={() => onSelect(preset)}
            className={cn(
              "h-7 rounded-md px-2.5 text-xs font-normal max-md:h-9 max-md:px-3",
              isActive
                ? "border-primary/50 bg-primary/10 text-foreground hover:bg-primary/15 font-medium"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {preset.label}
          </Button>
        );
      })}
    </div>
  );
}

function RangePickerFooter({
  summary,
  hasValue,
  valid,
  onClear,
  onCancel,
  onApply,
}: {
  summary: ReactNode;
  hasValue: boolean;
  valid: boolean;
  onClear: () => void;
  onCancel: () => void;
  onApply: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 border-t px-3.5 py-2.5 max-md:px-4 max-md:py-3">
      {summary}
      <div className="flex items-center justify-end gap-2">
        {hasValue && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mr-auto max-md:h-10"
            onClick={onClear}
            aria-label="Limpiar fechas"
          >
            Limpiar
          </Button>
        )}
        <Button type="button" variant="outline" size="sm" className="max-md:h-10" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="button" size="sm" className="max-md:h-10" disabled={!valid} onClick={onApply}>
          Aplicar rango
        </Button>
      </div>
    </div>
  );
}
