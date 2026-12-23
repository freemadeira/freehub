/**
 * A draggable card on a board or pipeline. While one is dragged, dnd-kit
 * leaves a hidden copy where it will land; it shows here as an empty dashed
 * slot. dnd-kit mirrors the dragged card's inline styles onto that copy, so the
 * slot overrides the tilt to stay upright.
 */
export const CARD_SURFACE =
  "rounded-2xl [--surface:var(--card)] hover:[--surface:var(--muted)] bg-surface outline-none transition-colors duration-180 [-webkit-touch-callout:none] focus-visible:ring-3 focus-visible:ring-ring/50 data-dnd-dragging:[--surface:var(--popover)] data-dnd-dragging:ring-1 data-dnd-dragging:ring-border data-dnd-placeholder:visible! data-dnd-placeholder:rotate-none! data-dnd-placeholder:bg-foreground/[0.03] data-dnd-placeholder:ring-0 data-dnd-placeholder:outline-2 data-dnd-placeholder:-outline-offset-2 data-dnd-placeholder:outline-foreground/15 data-dnd-placeholder:outline-dashed data-dnd-placeholder:*:invisible";
