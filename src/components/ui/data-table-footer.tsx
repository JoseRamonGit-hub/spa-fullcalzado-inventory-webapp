import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const dataTableFooterVariants = cva(
  "flex min-h-10 shrink-0 items-center justify-between gap-3 border-t px-3 py-1 text-xs transition-colors md:px-4",
  {
    variants: {
      variant: {
        default: "border-border/60",
        selection: "border-primary/30 bg-primary/8 md:text-[13px]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

type DataTableFooterProps = ComponentProps<"footer"> & VariantProps<typeof dataTableFooterVariants>;

function DataTableFooter({ className, variant = "default", ...props }: DataTableFooterProps) {
  return (
    <footer
      data-slot="data-table-footer"
      data-variant={variant}
      className={cn(dataTableFooterVariants({ variant }), className)}
      {...props}
    />
  );
}

export { DataTableFooter, dataTableFooterVariants };
