import { CollisionPriority } from "@dnd-kit/abstract";
import { DragDropProvider, useDroppable } from "@dnd-kit/react";
import { EllipsisIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";

import { IconButton } from "@/components/icon-button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useBoard } from "@/features/board/board-context";
import { Bucket } from "@/features/board/bucket";
import { backlogGroups } from "@/features/board/card-order";
import { SortableCardRow } from "@/features/board/card-tile";
import { AddButton } from "@/features/board/quick-add";
import { SprintDialog } from "@/features/board/sprint-dialog";
import { useCardDrag } from "@/features/board/use-card-drag";
import {
  createSprint,
  deleteSprint,
  startSprint,
  updateCard,
} from "@/lib/actions";
import type { Card, Sprint } from "@/lib/model";
import { activeSprint, startingStatus } from "@/lib/model";
import { plural } from "@/lib/utils";

const BACKLOG = "backlog";

function sprintOf(group: string): string | undefined {
  return group === BACKLOG ? undefined : group;
}

interface DropBucketProps {
  id: string;
  title: string;
  cards: Card[];
  actions?: ReactNode;
}

function DropBucket({ id, title, cards, actions }: DropBucketProps) {
  const { board, canEdit, newCard } = useBoard();
  const { ref } = useDroppable({
    accept: "card",
    collisionPriority: CollisionPriority.Low,
    id,
    type: "bucket",
  });
  return (
    <Bucket actions={actions} count={cards.length} ref={ref} title={title}>
      {cards.map((card, index) => (
        <SortableCardRow card={card} group={id} index={index} key={card.id} />
      ))}
      {canEdit && (
        <AddButton
          label="Add card"
          onClick={() =>
            newCard({
              sprint: sprintOf(id),
              status: startingStatus(board.statuses),
            })
          }
        />
      )}
    </Bucket>
  );
}

function SprintActions({
  sprint,
  onStart,
}: {
  sprint: Sprint;
  onStart?: () => void;
}) {
  const { board, content } = useBoard();
  const [dialog, setDialog] = useState<"edit" | "delete">();
  const count = content.cards.filter(
    (card) => card.sprint === sprint.id
  ).length;

  return (
    <>
      {onStart && (
        <Button
          onClick={() => {
            startSprint(board, sprint, content);
            onStart();
          }}
          size="sm"
          variant="outline"
        >
          Start sprint
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<IconButton label={`${sprint.title} options`} />}
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setDialog("edit")}>
            <PencilIcon />
            Edit
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => setDialog("delete")}
            variant="destructive"
          >
            <Trash2Icon />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <SprintDialog
        onOpenChange={(open) => setDialog(open ? "edit" : undefined)}
        open={dialog === "edit"}
        sprint={sprint}
      />
      <AlertDialog
        onOpenChange={(open) => setDialog(open ? "delete" : undefined)}
        open={dialog === "delete"}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {sprint.title}?</AlertDialogTitle>
            <AlertDialogDescription>
              {count === 0
                ? "This can’t be undone."
                : `${plural(count, "card")} ${count === 1 ? "moves" : "move"} to the backlog.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteSprint(board, sprint, content)}
              variant="destructive"
            >
              Delete sprint
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function BacklogView({
  onSprintStarted,
}: {
  onSprintStarted: () => void;
}) {
  const { board, canEdit, content, cards } = useBoard();
  const active = activeSprint(content);
  const { backlog, future, planned } = backlogGroups(content, cards);
  const drag = useCardDrag<string>(
    { ...Object.fromEntries(planned), [BACKLOG]: backlog },
    (moves) => {
      for (const { card, group, rank } of moves) {
        updateCard(board, card, { rank, sprint: sprintOf(group) });
      }
    }
  );

  return (
    <DragDropProvider {...drag.props}>
      <div className="flex flex-col gap-3">
        {future.map((sprint) => (
          <DropBucket
            actions={
              canEdit && (
                <SprintActions
                  onStart={active ? undefined : onSprintStarted}
                  sprint={sprint}
                />
              )
            }
            cards={drag.groups[sprint.id] ?? []}
            id={sprint.id}
            key={sprint.id}
            title={sprint.title}
          />
        ))}
        <DropBucket
          actions={
            canEdit && (
              <Button
                className="text-muted-foreground"
                onClick={() => createSprint(board, content)}
                size="sm"
                variant="ghost"
              >
                <PlusIcon />
                New sprint
              </Button>
            )
          }
          cards={drag.groups[BACKLOG] ?? []}
          id={BACKLOG}
          title="Backlog"
        />
      </div>
    </DragDropProvider>
  );
}
