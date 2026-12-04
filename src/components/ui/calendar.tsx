"use client";

import * as React from "react";
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { DayPicker, defaultDateLib, getDefaultClassNames, type DayButton } from "react-day-picker";

import { buttonVariants, type Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatCalendarDateForBackend } from "@/utils/formatters";

const DEFAULT_CLASS_NAMES = getDefaultClassNames();

const MONTHS_SHORT_ES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"] as const;
const MONTHS_LONG_ES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
] as const;
const WEEKDAYS_SHORT_ES = ["do", "lu", "ma", "mi", "ju", "vi", "sá"] as const;
const WEEKDAYS_LONG_ES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"] as const;

/**
 * Reemplaza los cientos de llamadas a `date-fns/format` que `DayPicker` ejecuta en cada render
 * (62 días × 4–5 formatos) por accesos O(1) en tablas estáticas.
 */
const FAST_DATE_LIB_OVERRIDES: NonNullable<React.ComponentProps<typeof DayPicker>["dateLib"]> = {
  format: (date, formatStr, options) => {
    switch (formatStr) {
      case "yyyy-MM-dd":
        return formatCalendarDateForBackend(date);
      case "yyyy-MM":
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      case "d":
        return String(date.getDate());
      case "yyyy":
        return String(date.getFullYear());
      case "LLL":
        return MONTHS_SHORT_ES[date.getMonth()];
      case "LLLL":
        return MONTHS_LONG_ES[date.getMonth()];
      case "LLLL y":
        return `${MONTHS_LONG_ES[date.getMonth()]} ${date.getFullYear()}`;
      case "cccccc":
        return WEEKDAYS_SHORT_ES[date.getDay()];
      case "cccc":
        return WEEKDAYS_LONG_ES[date.getDay()];
      case "PPPP":
        return `${WEEKDAYS_LONG_ES[date.getDay()]}, ${date.getDate()} de ${MONTHS_LONG_ES[date.getMonth()]} de ${date.getFullYear()}`;
      default:
        return defaultDateLib.format(date, formatStr, options);
    }
  },
};

const DEFAULT_FORMATTERS: React.ComponentProps<typeof DayPicker>["formatters"] = {
  formatMonthDropdown: (date) => MONTHS_SHORT_ES[date.getMonth()],
  formatYearDropdown: (date) => String(date.getFullYear()),
  formatDay: (date) => String(date.getDate()),
  formatWeekdayName: (date) => WEEKDAYS_SHORT_ES[date.getDay()],
};

const CalendarRoot: NonNullable<React.ComponentProps<typeof DayPicker>["components"]>["Root"] = ({
  className,
  rootRef,
  ...props
}) => <div data-slot="calendar" ref={rootRef} className={cn(className)} {...props} />;

const CalendarChevron: NonNullable<React.ComponentProps<typeof DayPicker>["components"]>["Chevron"] = ({
  className,
  orientation,
  ...props
}) => {
  if (orientation === "left") {
    return <ChevronLeftIcon className={cn("size-4", className)} {...props} />;
  }
  if (orientation === "right") {
    return <ChevronRightIcon className={cn("size-4", className)} {...props} />;
  }
  return <ChevronDownIcon className={cn("size-4", className)} {...props} />;
};

const CalendarWeekNumber: NonNullable<React.ComponentProps<typeof DayPicker>["components"]>["WeekNumber"] = ({
  children,
  ...props
}) => (
  <td {...props}>
    <div className="flex size-(--cell-size) items-center justify-center text-center">{children}</div>
  </td>
);

const BASE_DAY_BUTTON_CLASS =
  "inline-flex aspect-square size-auto w-full min-w-(--cell-size) cursor-pointer items-center justify-center rounded-md text-sm font-normal leading-none tabular-nums outline-none transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-50 group-data-[focused=true]/day:relative group-data-[focused=true]/day:z-10 group-data-[focused=true]/day:border-ring group-data-[focused=true]/day:ring-[3px] group-data-[focused=true]/day:ring-ring/50 data-[selected-single=true]:bg-primary data-[selected-single=true]:font-medium data-[selected-single=true]:text-primary-foreground data-[selected-single=true]:hover:bg-primary/90 data-[range-single=true]:rounded-md data-[range-single=true]:bg-primary data-[range-single=true]:font-medium data-[range-single=true]:text-primary-foreground data-[range-single=true]:hover:bg-primary/90 data-[range-start=true]:rounded-l-md data-[range-start=true]:rounded-r-none data-[range-start=true]:bg-primary data-[range-start=true]:font-medium data-[range-start=true]:text-primary-foreground data-[range-start=true]:hover:bg-primary/90 data-[range-end=true]:rounded-l-none data-[range-end=true]:rounded-r-md data-[range-end=true]:bg-primary data-[range-end=true]:font-medium data-[range-end=true]:text-primary-foreground data-[range-end=true]:hover:bg-primary/90 data-[range-middle=true]:rounded-none data-[range-middle=true]:bg-primary/15 data-[range-middle=true]:text-foreground data-[range-middle=true]:hover:bg-primary/25";

function CalendarDayButton({ className, day, modifiers, ...props }: React.ComponentProps<typeof DayButton>) {
  const ref = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (modifiers.focused) ref.current?.focus();
  }, [modifiers.focused]);

  const isRangeSingle = Boolean(modifiers.range_start && modifiers.range_end);
  const isRangeStartOnly = Boolean(modifiers.range_start && !modifiers.range_end);
  const isRangeEndOnly = Boolean(modifiers.range_end && !modifiers.range_start);
  const isSelectedSingle = Boolean(
    modifiers.selected && !modifiers.range_start && !modifiers.range_end && !modifiers.range_middle,
  );

  return (
    <button
      ref={ref}
      type="button"
      data-day={formatCalendarDateForBackend(day.date)}
      data-selected-single={isSelectedSingle || undefined}
      data-range-single={isRangeSingle || undefined}
      data-range-start={isRangeStartOnly || undefined}
      data-range-end={isRangeEndOnly || undefined}
      data-range-middle={modifiers.range_middle || undefined}
      className={className ? `${BASE_DAY_BUTTON_CLASS} ${className}` : BASE_DAY_BUTTON_CLASS}
      {...props}
    />
  );
}

const DEFAULT_COMPONENTS: React.ComponentProps<typeof DayPicker>["components"] = {
  Root: CalendarRoot,
  Chevron: CalendarChevron,
  DayButton: CalendarDayButton,
  WeekNumber: CalendarWeekNumber,
};

const Calendar = React.memo(function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  captionLayout = "label",
  buttonVariant = "ghost",
  formatters,
  components,
  dateLib,
  ...props
}: React.ComponentProps<typeof DayPicker> & {
  buttonVariant?: React.ComponentProps<typeof Button>["variant"];
}) {
  const mergedFormatters = React.useMemo(
    () => (formatters ? { ...DEFAULT_FORMATTERS, ...formatters } : DEFAULT_FORMATTERS),
    [formatters],
  );

  const mergedComponents = React.useMemo(
    () => (components ? { ...DEFAULT_COMPONENTS, ...components } : DEFAULT_COMPONENTS),
    [components],
  );

  const mergedDateLib = React.useMemo(
    () => (dateLib ? { ...FAST_DATE_LIB_OVERRIDES, ...dateLib } : FAST_DATE_LIB_OVERRIDES),
    [dateLib],
  );

  const mergedClassNames = React.useMemo(
    () => ({
      root: cn("w-fit", DEFAULT_CLASS_NAMES.root),
      months: cn("relative flex flex-col gap-4 md:flex-row", DEFAULT_CLASS_NAMES.months),
      month: cn("flex w-full flex-col gap-4", DEFAULT_CLASS_NAMES.month),
      nav: cn("absolute inset-x-0 top-0 flex w-full items-center justify-between gap-1", DEFAULT_CLASS_NAMES.nav),
      button_previous: cn(
        buttonVariants({ variant: buttonVariant }),
        "size-(--cell-size) p-0 select-none aria-disabled:opacity-40",
        DEFAULT_CLASS_NAMES.button_previous,
      ),
      button_next: cn(
        buttonVariants({ variant: buttonVariant }),
        "size-(--cell-size) p-0 select-none aria-disabled:opacity-40",
        DEFAULT_CLASS_NAMES.button_next,
      ),
      month_caption: cn(
        "flex h-(--cell-size) w-full items-center justify-center px-(--cell-size)",
        DEFAULT_CLASS_NAMES.month_caption,
      ),
      dropdowns: cn(
        "flex h-(--cell-size) w-full items-center justify-center gap-1.5 text-sm font-medium",
        DEFAULT_CLASS_NAMES.dropdowns,
      ),
      dropdown_root: cn(
        "relative rounded-md border border-input bg-background shadow-xs has-focus:border-ring has-focus:ring-[3px] has-focus:ring-ring/50",
        DEFAULT_CLASS_NAMES.dropdown_root,
      ),
      dropdown: cn("absolute inset-0 bg-popover opacity-0", DEFAULT_CLASS_NAMES.dropdown),
      caption_label: cn(
        "font-medium select-none",
        captionLayout === "label"
          ? "text-sm"
          : "flex h-8 items-center gap-1 rounded-md pr-1 pl-2 text-sm [&>svg]:size-3.5 [&>svg]:text-muted-foreground",
        DEFAULT_CLASS_NAMES.caption_label,
      ),
      month_grid: cn("w-full border-collapse", DEFAULT_CLASS_NAMES.month_grid),
      weekdays: cn("flex", DEFAULT_CLASS_NAMES.weekdays),
      weekday: cn(
        "flex-1 rounded-md text-[0.75rem] font-medium text-muted-foreground select-none",
        DEFAULT_CLASS_NAMES.weekday,
      ),
      week: cn("mt-2 flex w-full", DEFAULT_CLASS_NAMES.week),
      week_number_header: cn("w-(--cell-size) select-none", DEFAULT_CLASS_NAMES.week_number_header),
      week_number: cn("text-[0.8rem] text-muted-foreground select-none", DEFAULT_CLASS_NAMES.week_number),
      day: cn("group/day relative aspect-square h-full w-full p-0 text-center select-none", DEFAULT_CLASS_NAMES.day),
      range_start: DEFAULT_CLASS_NAMES.range_start,
      range_middle: DEFAULT_CLASS_NAMES.range_middle,
      range_end: DEFAULT_CLASS_NAMES.range_end,
      today: cn("rounded-md bg-accent/80 font-semibold text-foreground", DEFAULT_CLASS_NAMES.today),
      outside: cn("text-muted-foreground/60 aria-selected:text-muted-foreground", DEFAULT_CLASS_NAMES.outside),
      disabled: cn("text-muted-foreground/45 opacity-50", DEFAULT_CLASS_NAMES.disabled),
      hidden: cn("invisible", DEFAULT_CLASS_NAMES.hidden),
      ...classNames,
    }),
    [buttonVariant, captionLayout, classNames],
  );

  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn(
        "group/calendar bg-background p-3 [--cell-size:--spacing(8)] [[data-slot=card-content]_&]:bg-transparent [[data-slot=popover-content]_&]:bg-transparent",
        String.raw`rtl:**:[.rdp-button\_next>svg]:rotate-180`,
        String.raw`rtl:**:[.rdp-button\_previous>svg]:rotate-180`,
        className,
      )}
      captionLayout={captionLayout}
      dateLib={mergedDateLib}
      formatters={mergedFormatters}
      classNames={mergedClassNames}
      components={mergedComponents}
      {...props}
    />
  );
});

export { Calendar, CalendarDayButton };
