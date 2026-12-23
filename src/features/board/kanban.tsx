import { CollisionPriority } from "@dnd-kit/abstract";
import { DragDropProvider, useDroppable } from "@dnd-kit/react";
import { cn } from "cn";
import type { ReactNode } from "react";

import { useBoard } from "@/features/board/board-context";
import { CardTile } from "@/features/board/card-tile";
import { AddButton } from "@/features/board/quick-add";
import { useCardDrag } from "@/features/board/use-card-drag";
import { STATUS_STYLES } from "@/features/card/card-fields";
import { updateCard } from "@/lib/actions";
import type { Card, Sprint, Status } from "@/lib/model";
import { isClosed, STATUSES } from "@/lib/model";

interface ColumnProps {
  status: Status;
  label: string;
  count: number;
  onAdd?: () => void;
  /** The column's cards. */
  children: ReactNode;
}

export function Column({ status, label, count, onAdd, children }: ColumnProps) {
  const { ref } = useDroppable({
    accept: "card",
    collisionPriority: CollisionPriority.Low,
    id: status,
    type: "column",
  });
  const { icon: Icon, className } = STATUS_STYLES[status];
  return (
    <section className="flex min-h-0 flex-col" ref={ref}>
      <h3 className="flex h-9 shrink-0 items-center gap-2 px-1 text-sm font-semibold">
        <Icon aria-hidden className={cn("size-4 shrink-0", className)} />
        {label}
        <span className="text-muted-foreground ml-auto font-normal tabular-nums">
          {count}
        </span>
      </h3>
      {/* Scrolls on its own under the header, so the page stays put; a little
          wider than the cards, so it doesn't clip their focus rings. */}
      <div className="-mx-1 flex min-h-0 flex-col gap-2 overflow-y-auto overscroll-contain px-1 pt-1 pb-2">
        {children}
        {onAdd && <AddButton label="Add card" onClick={onAdd} />}
      </div>
    </section>
  );
}

/** The columns side by side, scrolling sideways when they don't fit. */
export function Columns({ children }: { children: ReactNode }) {
  return (
    <div className="relative -mx-4 grid min-h-0 grow auto-cols-[minmax(17rem,1fr)] grid-flow-col grid-rows-1 gap-4 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6">
      {children}
    </div>
  );
}

/**
 * The cards in a group per status, kept in drag order while one moves; a card
 * dropped in another group takes its status.
 */
export function useStatusDrag(cards: Card[]) {
  const { board } = useBoard();
  const columns = Object.fromEntries(
    STATUSES.map(({ id }): [Status, Card[]] => [id, []])
  ) as Record<Status, Card[]>;
  for (const card of cards) {
    columns[card.status].push(card);
  }
  const drag = useCardDrag(columns, (moves) => {
    for (const { card, group, rank } of moves) {
      updateCard(board, card, { rank, status: group });
    }
  });
  return { ...drag, columns };
}

interface KanbanProps {
  cards: Card[];
  /** The sprint the cards are in, which new cards join. */
  sprint: Sprint;
}

/**
 * Cards in a column per status the board uses. Any other status shows only
 * while cards are in it, so none of them go missing.
 */
export function Kanban({ cards, sprint }: KanbanProps) {
  const { board, canEdit, newCard } = useBoard();
  const drag = useStatusDrag(cards);
  // Which columns show goes by the cards before the drag, so a column emptied
  // by it stays put until the drop.
  const shown = STATUSES.filter(
    ({ id }) => board.statuses.includes(id) || drag.columns[id].length > 0
  );

  return (
    <DragDropProvider {...drag.props}>
      <Columns>
        {shown.map(({ id, label }) => (
          <Column
            count={drag.groups[id].length}
            key={id}
            label={label}
            onAdd={
              canEdit && board.statuses.includes(id) && !isClosed(id)
                ? () => newCard({ sprint: sprint.id, status: id })
                : undefined
            }
            status={id}
          >
            {drag.groups[id].map((card, index) => (
              <CardTile card={card} group={id} index={index} key={card.id} />
            ))}
          </Column>
        ))}
      </Columns>
    </DragDropProvider>
  );
}
