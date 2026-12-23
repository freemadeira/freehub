import { cn } from "cn";
import { PlusIcon, TicketIcon } from "lucide-react";
import { Link, useLocation } from "wouter";

import { ProjectAvatar } from "@/components/project-avatar";
import { TimelineTime } from "@/components/timeline";
import { TopBar } from "@/components/top-bar";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import type { WebsiteConfig } from "@/config";
import {
  eventName,
  eventPath,
  formatWhen,
  languageName,
  STATUS_DOTS,
  STATUS_LABELS,
} from "@/features/tickets/tickets-context";
import { canEdit } from "@/lib/model";
import type { Project } from "@/lib/project";
import { createEvent } from "@/lib/ticket-actions";
import type { TicketedEvent, TicketsContent } from "@/lib/tickets";
import { currentVersion, eventStatus } from "@/lib/tickets";

/** By the list's own width, as the sidebar takes its share of the window's. */
const ROW =
  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-3 @3xl:grid-cols-[minmax(0,1fr)_11rem_6rem_11rem_7rem]";

/** Starts an event and opens it. */
export function useNewEvent(project: Project) {
  const [, navigate] = useLocation();
  return () => {
    const { id } = createEvent(project);
    navigate(eventPath(project, { id }));
  };
}

function EventRow({
  project,
  website,
  event,
}: {
  project: Project;
  website: WebsiteConfig;
  event: TicketedEvent;
}) {
  const name = eventName(event, website);
  const status = eventStatus(event);
  const version = currentVersion(event);
  const tickets = version?.tickets.length ?? 0;
  return (
    <li>
      <Link
        className={cn(
          ROW,
          "hover:bg-foreground/5 focus-visible:ring-ring/50 rounded-xl py-3 transition-colors duration-180 outline-none focus-visible:ring-3"
        )}
        href={eventPath(project, event, name)}
      >
        <span className="flex min-w-0 items-center gap-2">
          {/* Where the status has no column, its dot goes by the name. */}
          <span
            aria-hidden
            className={cn(
              "size-2 shrink-0 rounded-full @3xl:hidden",
              STATUS_DOTS[status]
            )}
          />
          <span
            className={cn(
              "truncate font-medium",
              !name && "text-muted-foreground"
            )}
          >
            {name || "Untitled event"}
          </span>
          <span className="sr-only @3xl:hidden">, {STATUS_LABELS[status]}</span>
        </span>
        <span className="text-muted-foreground truncate text-sm tabular-nums">
          {(version && formatWhen(version)) || "No dates yet"}
        </span>
        <span className="text-muted-foreground text-sm tabular-nums @max-3xl:hidden">
          {tickets === 1 ? "1 kind" : `${tickets} kinds`}
        </span>
        <span className="text-muted-foreground flex items-center gap-2 text-sm @max-3xl:hidden">
          <span
            aria-hidden
            className={cn("size-2 shrink-0 rounded-full", STATUS_DOTS[status])}
          />
          <span className="truncate">{STATUS_LABELS[status]}</span>
        </span>
        <TimelineTime
          at={event.updatedAt}
          className="text-sm @max-3xl:hidden"
        />
      </Link>
    </li>
  );
}

/** A project's ticketed events: every one, the latest to start first, and a way to start one. */
export function TicketsPage({
  project,
  website,
  tickets,
  loaded,
  pubkey,
}: {
  project: Project;
  website: WebsiteConfig;
  tickets: TicketsContent;
  loaded: boolean;
  pubkey: string;
}) {
  const editable = canEdit(project, pubkey);
  const newEvent = useNewEvent(project);
  const languages = website.locales.map(languageName).join(" and ");

  let body = (
    <div className="@container flex flex-col gap-1">
      <div
        aria-hidden
        className={cn(
          ROW,
          "text-muted-foreground pb-1 text-xs font-medium @max-3xl:hidden"
        )}
      >
        <span>Event</span>
        <span>When</span>
        <span>Ticket kinds</span>
        <span>Status</span>
        <span>Last change</span>
      </div>
      <ul className="flex flex-col">
        {tickets.events.map((event) => (
          <EventRow
            event={event}
            key={event.id}
            project={project}
            website={website}
          />
        ))}
      </ul>
    </div>
  );
  if (tickets.events.length === 0 && !loaded) {
    body = (
      <div aria-busy className="flex flex-col gap-2">
        <Skeleton className="h-12 rounded-xl" />
        <Skeleton className="h-12 rounded-xl" />
        <Skeleton className="h-12 rounded-xl" />
      </div>
    );
  } else if (tickets.events.length === 0) {
    body = editable ? (
      <Empty className="bg-card rounded-2xl py-10">
        <EmptyDescription className="mt-0 max-w-sm">
          Set up the events {website.name} sells tickets for, with their tickets
          and add-ons, in {languages}. Nothing goes on sale until you publish
          it.
        </EmptyDescription>
        <Button onClick={newEvent}>
          <PlusIcon />
          New event
        </Button>
      </Empty>
    ) : (
      <p className="text-muted-foreground text-sm">No events yet.</p>
    );
  }

  return (
    <>
      <TopBar
        crumbs={[
          {
            href: `/p/${project.slug}`,
            icon: <ProjectAvatar project={project} />,
            label: project.title,
          },
          {
            icon: (
              <TicketIcon className="text-muted-foreground size-4 shrink-0" />
            ),
            label: "Tickets",
          },
        ]}
      >
        {editable && tickets.events.length > 0 && (
          <Button onClick={newEvent} size="sm" variant="outline">
            <PlusIcon />
            New event
          </Button>
        )}
      </TopBar>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-4 pt-4 pb-10 sm:px-6">
        <p className="text-muted-foreground text-sm">
          Sold on{" "}
          <a
            className="text-foreground underline decoration-current/30 underline-offset-3 hover:decoration-current"
            href={website.url}
            rel="noopener noreferrer"
            target="_blank"
          >
            {website.name}
          </a>
          , in {languages}.
        </p>
        {body}
      </main>
    </>
  );
}
