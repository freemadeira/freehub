import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react";
import type { CSSProperties } from "react";
import { Toaster as Sonner } from "sonner";
import type { ToasterProps } from "sonner";

import { useObservableValue } from "@/hooks/use-observable-value";
import { theme$ } from "@/lib/theme";

function Toaster(props: ToasterProps) {
  const theme = useObservableValue(theme$);

  return (
    <Sonner
      className="toaster group"
      icons={{
        error: <OctagonXIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
        success: <CircleCheckIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
      }}
      style={
        {
          "--border-radius": "var(--radius-2xl)",
          "--normal-bg": "var(--popover)",
          "--normal-border": "var(--border)",
          "--normal-text": "var(--popover-foreground)",
          fontFamily: "inherit",
        } as CSSProperties
      }
      theme={theme}
      toastOptions={{
        classNames: {
          // Over Sonner's own styles, which win by their selectors.
          actionButton:
            "h-7! rounded-full! bg-foreground/8! px-3! text-xs! text-foreground! transition-colors! hover:bg-foreground/12!",
          toast: "shadow-none!",
        },
      }}
      {...props}
    />
  );
}

export { Toaster };
