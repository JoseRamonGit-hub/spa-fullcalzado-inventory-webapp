import * as React from "react";
import { NumericFormat } from "react-number-format";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const MAX_SIGNIFICANT_DIGITS = 15;

type BaseNumericInputProps = Omit<
  React.ComponentProps<"input">,
  "children" | "type" | "value" | "defaultValue" | "onChange" | "min" | "max" | "step"
>;

export type NumericInputProps = BaseNumericInputProps & {
  value: number | null;
  onValueChange: (value: number | null) => void;
  decimalScale?: number;
  customInput?: React.ComponentType<React.ComponentProps<"input">>;
};

export function NumericInput({
  value,
  onValueChange,
  decimalScale = 2,
  customInput = Input,
  inputMode,
  autoComplete = "off",
  className,
  ref,
  ...props
}: NumericInputProps) {
  return (
    <NumericFormat
      {...props}
      customInput={customInput}
      getInputRef={ref}
      type="text"
      inputMode={inputMode ?? (decimalScale === 0 ? "numeric" : "decimal")}
      autoComplete={autoComplete}
      data-numeric-input="true"
      thousandSeparator=","
      decimalSeparator="."
      decimalScale={decimalScale}
      allowNegative={false}
      isAllowed={({ value: rawValue }) => rawValue.replace(".", "").length <= MAX_SIGNIFICANT_DIGITS}
      value={value !== null && Number.isFinite(value) ? value : ""}
      onValueChange={(values, sourceInfo) => {
        if (sourceInfo.source !== "event") return;
        const nextValue =
          typeof values.floatValue === "number" && Number.isFinite(values.floatValue) ? values.floatValue : null;
        onValueChange(nextValue);
      }}
      className={cn("tabular-nums", className)}
    />
  );
}
