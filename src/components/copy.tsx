import { CheckIcon, CopyIcon } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { IconButton } from "@/components/icon-button";

const ICON_SWAP = {
  animate: { filter: "blur(0px)", opacity: 1, scale: 1 },
  exit: { filter: "blur(4px)", opacity: 0, scale: 0.25 },
  initial: { filter: "blur(4px)", opacity: 0, scale: 0.25 },
  transition: { bounce: 0, duration: 0.3, type: "spring" },
} as const;

const ICON_SWAP_REDUCED = {
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  initial: { opacity: 0 },
  transition: { duration: 0.15 },
} as const;

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    toast.error("Couldn’t copy to the clipboard.");
    return false;
  }
}

/** Copies the text, and says so. */
export async function copyAndTell(text: string, told: string): Promise<void> {
  if (await copyText(text)) {
    toast.success(told);
  }
}

export function useCopy(): { copied: boolean; copy: (text: string) => void } {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async (text: string) => {
    setCopied(await copyText(text));
  };

  return { copied, copy };
}

/** Copies the value on click; joins an enclosing FluidTooltip.Group. */
export function CopyButton({
  value,
  label,
  className,
}: {
  value: string;
  label: string;
  className?: string;
}) {
  const { copied, copy } = useCopy();
  const reduced = useReducedMotion();
  return (
    <IconButton
      className={className}
      keepTooltipOnClick
      label={label}
      onClick={() => copy(value)}
      tooltip={copied ? "Copied" : label}
    >
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          className="flex"
          key={copied ? "copied" : "copy"}
          {...(reduced ? ICON_SWAP_REDUCED : ICON_SWAP)}
        >
          {copied ? <CheckIcon /> : <CopyIcon />}
        </motion.span>
      </AnimatePresence>
    </IconButton>
  );
}
