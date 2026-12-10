import { useId, type ReactNode } from "react";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";
import { COMPACT_FIELD_LABEL_CLASS_NAME } from "@/components/forms/field-wrapper";

export type RadioCardOption = {
  value: string;
  label: string;
  /** Descripción breve dentro de la opción, debajo del título. */
  description?: string;
  /** Recordatorio de una línea bajo las opciones, solo mientras esta opción está elegida. */
  hint?: string;
};

type RadioCardGroupProps = {
  name?: string;
  label: string;
  options: readonly RadioCardOption[];
  value: string;
  onValueChange: (value: string) => void;
  onBlur?: () => void;
  variant?: "cards" | "list";
  layout?: "auto" | "stack";
  compact?: boolean;
  disabled?: boolean;
  required?: boolean;
  isInvalid?: boolean;
  error?: ReactNode;
  className?: string;
};

/** Opciones de radio como tarjetas o lista dividida coherente con el sistema de formularios. */
export function RadioCardGroup({
  name,
  label,
  options,
  value,
  onValueChange,
  onBlur,
  variant = "cards",
  layout = "auto",
  compact,
  disabled,
  required,
  isInvalid,
  error,
  className,
}: RadioCardGroupProps) {
  const generatedId = useId();
  const baseId = name ?? generatedId;
  const legendId = `${baseId}-legend`;
  const selectedHint = options.find((option) => option.value === value)?.hint;
  const isList = variant === "list";

  return (
    // El legend queda fuera del flex: su margen lo separa de las opciones como el de un rótulo de campo compacto.
    <FieldSet
      data-invalid={isInvalid || undefined}
      className={cn(compact && "has-[>[data-slot=radio-group]]:gap-1.5", className)}
    >
      <FieldLegend
        id={legendId}
        variant="label"
        className={cn(compact && [COMPACT_FIELD_LABEL_CLASS_NAME, "mb-1.5 data-[variant=label]:text-[11px]"])}
      >
        {label}
      </FieldLegend>
      <RadioGroup
        aria-labelledby={legendId}
        name={name}
        value={value}
        onValueChange={onValueChange}
        onBlur={onBlur}
        disabled={disabled}
        required={required}
        className={cn(
          isList
            ? "bg-card divide-border/60 gap-0 divide-y overflow-hidden rounded-md border"
            : [layout === "auto" ? "sm:auto-cols-fr sm:grid-flow-col" : "grid-cols-1", compact && "gap-2"],
        )}
      >
        {options.map((option) => {
          const itemId = `${baseId}-${option.value}`;
          const titleId = `${itemId}-title`;
          const descriptionId = `${itemId}-description`;
          const isChecked = value === option.value;

          if (isList) {
            return (
              <label
                key={option.value}
                htmlFor={itemId}
                className={cn(
                  "flex cursor-pointer items-center gap-2.5 px-3 py-2 text-[13px] transition-colors",
                  isChecked ? "bg-primary/[0.06] text-foreground" : "text-foreground/85 hover:bg-muted/40",
                  disabled && "cursor-not-allowed opacity-50",
                )}
              >
                <RadioGroupItem
                  value={option.value}
                  id={itemId}
                  aria-labelledby={titleId}
                  aria-describedby={option.description ? descriptionId : undefined}
                  aria-invalid={isInvalid || undefined}
                  className="shrink-0"
                />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span id={titleId} className={cn("leading-snug", isChecked ? "font-medium" : "font-normal")}>
                    {option.label}
                  </span>
                  {option.description && (
                    <span id={descriptionId} className="text-muted-foreground text-xs leading-snug font-normal">
                      {option.description}
                    </span>
                  )}
                </span>
              </label>
            );
          }

          return (
            <FieldLabel
              key={option.value}
              htmlFor={itemId}
              className={cn(
                "bg-card not-has-data-[state=checked]:hover:border-primary/40 cursor-pointer transition-colors",
                compact && "[&>*]:data-[slot=field]:px-3 [&>*]:data-[slot=field]:py-2.5",
              )}
            >
              <Field
                orientation="horizontal"
                data-invalid={isInvalid || undefined}
                data-disabled={disabled || undefined}
              >
                <RadioGroupItem
                  value={option.value}
                  id={itemId}
                  aria-labelledby={titleId}
                  aria-describedby={option.description ? descriptionId : undefined}
                  aria-invalid={isInvalid || undefined}
                />
                {option.description ? (
                  <FieldContent className="gap-0.5">
                    <FieldTitle
                      id={titleId}
                      className={cn(compact && "text-[13px] leading-snug", isChecked ? "font-semibold" : "font-medium")}
                    >
                      {option.label}
                    </FieldTitle>
                    <FieldDescription id={descriptionId} className="text-xs leading-snug">
                      {option.description}
                    </FieldDescription>
                  </FieldContent>
                ) : (
                  <FieldTitle id={titleId} className={isChecked ? "font-semibold" : "font-medium"}>
                    {option.label}
                  </FieldTitle>
                )}
              </Field>
            </FieldLabel>
          );
        })}
      </RadioGroup>
      {selectedHint && <FieldDescription className={cn(compact && "text-xs")}>{selectedHint}</FieldDescription>}
      {error}
    </FieldSet>
  );
}
