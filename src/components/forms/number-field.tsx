import { useFieldContext } from "@/hooks/form";
import { cn } from "@/lib/utils";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { NumericInput, type NumericInputProps } from "../ui/numeric-input";
import { FieldWrapper, type FormFieldProps } from "./field-wrapper";

type NumberFieldProps = FormFieldProps &
  Omit<NumericInputProps, "id" | "name" | "value" | "onValueChange" | "customInput"> & {
    leftAddon?: React.ReactNode;
    rightAddon?: React.ReactNode;
    groupClassName?: string;
  };

export function NumberField({
  label,
  description,
  action,
  descriptionBelow,
  compact,
  hideErrorMessage,
  hideLabel,
  leftAddon,
  rightAddon,
  groupClassName,
  className,
  onBlur,
  ...props
}: NumberFieldProps) {
  const field = useFieldContext<number | null>();
  const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
  const hasGroup = Boolean(leftAddon || rightAddon);

  const handleBlur = (event: React.FocusEvent<HTMLInputElement>) => {
    field.handleBlur();
    onBlur?.(event);
  };

  const input = (
    <NumericInput
      {...props}
      customInput={hasGroup ? InputGroupInput : undefined}
      id={field.name}
      name={field.name}
      value={field.state.value}
      onValueChange={(nextValue) => field.handleChange(nextValue)}
      onBlur={handleBlur}
      aria-invalid={isInvalid}
      className={cn(className, leftAddon && "rounded-none border-0")}
    />
  );

  return (
    <FieldWrapper
      label={label}
      description={description}
      action={action}
      descriptionBelow={descriptionBelow}
      compact={compact}
      hideErrorMessage={hideErrorMessage}
      hideLabel={hideLabel}
    >
      {hasGroup ? (
        <InputGroup className={groupClassName}>
          {input}
          {leftAddon && <InputGroupAddon align="inline-start">{leftAddon}</InputGroupAddon>}
          {rightAddon && <InputGroupAddon align="inline-end">{rightAddon}</InputGroupAddon>}
        </InputGroup>
      ) : (
        input
      )}
    </FieldWrapper>
  );
}
