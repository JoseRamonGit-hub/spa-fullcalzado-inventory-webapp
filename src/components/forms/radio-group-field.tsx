import { FieldError } from "@/components/ui/field";
import { RadioCardGroup, type RadioCardOption } from "@/components/ui/radio-card-group";
import { useFieldContext } from "@/hooks/form";
import { cn } from "@/lib/utils";

export type RadioGroupFieldOption = RadioCardOption;

type RadioGroupFieldProps = {
  label: string;
  options: readonly RadioGroupFieldOption[];
  layout?: "auto" | "stack";
  compact?: boolean;
  disabled?: boolean;
};

/** Opciones como tarjetas seleccionables conectadas a TanStack Form. */
export function RadioGroupField({ label, options, layout = "auto", compact, disabled }: RadioGroupFieldProps) {
  const field = useFieldContext<string>();
  const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;

  return (
    <RadioCardGroup
      name={field.name}
      label={label}
      options={options}
      value={field.state.value}
      onValueChange={field.handleChange}
      onBlur={field.handleBlur}
      layout={layout}
      compact={compact}
      disabled={disabled}
      isInvalid={isInvalid}
      error={isInvalid ? <FieldError errors={field.state.meta.errors} className={cn(compact && "text-xs")} /> : null}
    />
  );
}
