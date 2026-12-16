import { move } from "@dnd-kit/helpers";
import { DragDropProvider } from "@dnd-kit/react";
import { useSortable } from "@dnd-kit/react/sortable";
import { cn } from "cn";
import { GripVerticalIcon } from "lucide-react";
import type { ReactNode } from "react";

import { SENSORS } from "@/features/board/use-card-drag";
import { languageName } from "@/features/tickets/tickets-context";
import type { Texts } from "@/lib/tickets";
import { textIn } from "@/lib/tickets";

/** Amber, for what's set but not finished: dark enough to read on the page. */
export const UNFINISHED = "text-amber-700 dark:text-amber-400";

/** The languages a text written in the main one isn't in yet. */
export function missingLanguages(
  texts: Texts,
  locales: readonly string[]
): string[] {
  const [main = "", ...others] = locales;
  return textIn(texts, main)
    ? others.filter((locale) => !textIn(texts, locale))
    : [];
}

/** Languages by name, as "Portuguese or Spanish". */
function languages(locales: string[]): string {
  return locales.map(languageName).join(" or ");
}

/**
 * What something lacks in other languages: its main text, or else what
 * comes with it, like a description, named.
 */
export function translationNote(
  main: Texts,
  extras: { name: string; texts: Texts[] }[],
  locales: readonly string[]
): string | undefined {
  const own = missingLanguages(main, locales);
  if (own.length > 0) {
    return `Not in ${languages(own)}`;
  }
  for (const extra of extras) {
    const missing = [
      ...new Set(
        extra.texts.flatMap((texts) => missingLanguages(texts, locales))
      ),
    ];
    if (missing.length > 0) {
      return `${extra.name} not in ${languages(missing)}`;
    }
  }
  return undefined;
}

/** A ticket, add-on, question or voucher in a list: its name and what's set about it, opened to edit. */
export function ItemRow({
  name,
  placeholder,
  details,
  aside,
  unfinished = false,
  translation,
  onOpen,
}: {
  name: string;
  placeholder: string;
  details: string[];
  /** At the end of the row, like its price. */
  aside?: string;
  /** Whether what's aside isn't set right yet, like a price the website can't charge. */
  unfinished?: boolean;
  /** What isn't translated yet, if anything. */
  translation?: string;
  onOpen?: () => void;
}) {
  const body = (
    <>
      <span className="flex min-w-0 grow flex-col gap-0.5">
        <span
          className={cn(
            "truncate font-medium",
            !name && "text-muted-foreground"
          )}
        >
          {name || placeholder}
        </span>
        {(details.length > 0 || translation) && (
          <span className="text-muted-foreground truncate text-xs">
            {details.join(" · ")}
            {translation && (
              <span className={UNFINISHED}>
                {details.length > 0 && " · "}
                {translation}
              </span>
            )}
          </span>
        )}
      </span>
      {aside && (
        <span
          className={cn(
            "shrink-0 text-sm font-medium",
            unfinished && UNFINISHED
          )}
        >
          {aside}
        </span>
      )}
    </>
  );
  const row =
    "flex w-full min-w-0 items-center gap-4 rounded-xl px-3 py-3 text-left";
  return onOpen ? (
    <button
      className={cn(
        row,
        "hover:bg-foreground/5 focus-visible:ring-ring/50 transition-colors duration-150 outline-none focus-visible:ring-3"
      )}
      onClick={onOpen}
      type="button"
    >
      {body}
    </button>
  ) : (
    <div className={row}>{body}</div>
  );
}

/** A quiet box for a list with nothing in it yet. */
export function EmptyList({ children }: { children: ReactNode }) {
  return (
    <p className="text-muted-foreground bg-muted/60 rounded-2xl px-4 py-6 text-center text-sm">
      {children}
    </p>
  );
}

function SortableItem<T extends { id: string }>({
  item,
  index,
  group,
  editable,
  label,
  render,
}: {
  item: T;
  index: number;
  group: string;
  editable: boolean;
  label: (item: T) => string;
  render: (item: T) => ReactNode;
}) {
  const { ref, handleRef, isDragging } = useSortable({
    disabled: !editable,
    group,
    id: item.id,
    index,
  });
  return (
    <li
      className={cn(
        "bg-background flex items-center rounded-xl transition-shadow duration-150",
        isDragging && "shadow-raised relative z-10"
      )}
      ref={ref}
    >
      {editable && (
        <button
          aria-label={`Move ${label(item)}`}
          className="text-muted-foreground/60 hover:text-foreground focus-visible:ring-ring/50 -mr-2 flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-full outline-none focus-visible:ring-3 active:cursor-grabbing"
          ref={handleRef}
          type="button"
        >
          <GripVerticalIcon aria-hidden className="size-4" />
        </button>
      )}
      <div className="min-w-0 grow">{render(item)}</div>
    </li>
  );
}

/**
 * Items its editors drag into the order the website shows them in, by a
 * handle beside each, with the mouse, a finger or the keyboard.
 */
export function SortableItems<T extends { id: string }>({
  items,
  group,
  editable,
  label,
  render,
  onMove,
}: {
  items: T[];
  /** Keeps drags within their own list. */
  group: string;
  editable: boolean;
  /** What each is called, for its handle. */
  label: (item: T) => string;
  render: (item: T) => ReactNode;
  /** The ids in their new order, once one has moved. */
  onMove: (ids: string[]) => void;
}) {
  return (
    <DragDropProvider
      onDragEnd={(event) => {
        if (event.canceled || !editable) {
          return;
        }
        const ordered = move(items, event);
        if (ordered.some((item, index) => item !== items[index])) {
          onMove(ordered.map((item) => item.id));
        }
      }}
      sensors={SENSORS}
    >
      <ul
        className={cn(
          "flex flex-col",
          editable ? "-mr-3 -ml-3 xl:-ml-8" : "-mx-3"
        )}
      >
        {items.map((item, index) => (
          <SortableItem
            editable={editable}
            group={group}
            index={index}
            item={item}
            key={item.id}
            label={label}
            render={render}
          />
        ))}
      </ul>
    </DragDropProvider>
  );
}
