import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "cn";
import type * as React from "react";

const FIELD =
  "w-full min-w-0 rounded-xl bg-field px-3 text-base outline-none transition-[box-shadow] placeholder:text-muted-foreground focus-visible:inset-ring-[1.5px] focus-visible:inset-ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:inset-ring-[1.5px] aria-invalid:inset-ring-destructive md:text-sm";

function Input({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      className={cn(FIELD, "h-9", className)}
      data-slot="input"
      {...props}
    />
  );
}

export { FIELD, Input };
