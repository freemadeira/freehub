import type { Plugins } from "@dnd-kit/abstract";
import type { Draggable } from "@dnd-kit/dom";
import { Accessibility } from "@dnd-kit/dom";
import { isSortable } from "@dnd-kit/dom/sortable";
import { move } from "@dnd-kit/helpers";
import { DragDropProvider } from "@dnd-kit/react";
import { useSortable } from "@dnd-kit/react/sortable";
import { cn } from "cn";
import { GripVerticalIcon } from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { useLayoutEffect, useMemo, useRef } from "react";

import { SENSORS } from "@/features/board/use-card-drag";
import { languageName } from "@/features/tickets/tickets-context";
import type { Texts } from "@/lib/tickets";
import { textIn } from "@/lib/tickets";

/** Amber, for what's set but not finished: dark enough to read on the page. */
export const UNFINISHED = "text-amber-700 dark:text-amber-400";

/** The languages a text written in the main one isn't in yet. */
function missingLanguages(texts: Texts, locales: readonly string[]): string[] {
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
  problem,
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
  /** What stops it being published, if anything. */
  problem?: string;
  /** What isn't translated yet, if anything. */
  translation?: string;
  onOpen?: () => void;
}) {
  const notes = [problem, translation].filter(Boolean);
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
        {(details.length > 0 || notes.length > 0) && (
          <span className="text-muted-foreground line-clamp-2 text-xs">
            {details.join(" · ")}
            {notes.length > 0 && (
              <span className={UNFINISHED}>
                {details.length > 0 && " · "}
                {notes.join(" · ")}
              </span>
            )}
          </span>
        )}
      </span>
      {aside && (
        <span
          className={cn(
            "shrink-0 text-sm font-medium tabular-nums",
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

/** The names and number of the items being moved, kept current for what's read out. */
interface Moving {
  name: (id: Draggable["id"]) => string;
  count: number;
}

/** Where an item is, as read out: "2 of 3". */
function placeOf(source: Draggable, moving: Moving, initial = false): string {
  if (!isSortable(source)) {
    return "";
  }
  const index = initial ? source.initialIndex : source.index;
  return `${index + 1} of ${moving.count}`;
}

type AccessibilityOptions = NonNullable<
  ConstructorParameters<typeof Accessibility>[1]
>;

/** What screen readers say as an item moves, by its name and place rather than its id. */
function announcing(moving: RefObject<Moving>): Plugins {
  const options: AccessibilityOptions = {
    announcements: {
      dragend: ({ operation: { source }, canceled }) => {
        if (!source) {
          return;
        }
        const name = moving.current.name(source.id);
        return canceled
          ? `${name} put back at ${placeOf(source, moving.current, true)}.`
          : `${name} dropped at ${placeOf(source, moving.current)}.`;
      },
      dragover: ({ operation: { source } }) =>
        source
          ? `${moving.current.name(source.id)} moved to ${placeOf(source, moving.current)}.`
          : undefined,
      dragstart: ({ operation: { source } }) =>
        source
          ? `Picked up ${moving.current.name(source.id)}, at ${placeOf(source, moving.current)}.`
          : undefined,
    },
    screenReaderInstructions: {
      draggable:
        "To move it, press Space, then the up and down arrows, then Space again to drop it, or Escape to put it back.",
    },
  };
  return [Accessibility.configure(options)];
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
  const moving = useRef<Moving>({ count: 0, name: String });
  useLayoutEffect(() => {
    moving.current = {
      count: items.length,
      name: (id) => {
        const item = items.find((each) => each.id === id);
        return item ? label(item) : "It";
      },
    };
  });
  // Made once: the provider sets its plugins up again whenever they change.
  const plugins = useMemo(
    () => (defaults: Plugins) => [
      ...defaults.filter((plugin) => plugin !== Accessibility),
      ...announcing(moving),
    ],
    []
  );
  return (
    <DragDropProvider
      onDragEnd={(event) => {
        if (event.canceled) {
          return;
        }
        const ordered = move(items, event);
        if (ordered.some((item, index) => item !== items[index])) {
          onMove(ordered.map((item) => item.id));
        }
      }}
      plugins={plugins}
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
