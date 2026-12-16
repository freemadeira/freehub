import type { WebsiteConfig } from "@/config";
import { getConfig } from "@/config";
import { RESERVED_TABLE_SLUGS } from "@/lib/crm";
import {
  TICKETED_EVENT_DRAFT_KIND,
  TICKETED_EVENT_KIND,
  newId,
} from "@/lib/model";
import { eventStore } from "@/lib/nostr";
import type { Project } from "@/lib/project";
import { publish } from "@/lib/publish";
import type { EventFields, TicketedEvent } from "@/lib/tickets";
import {
  blankEvent,
  currentVersion,
  eventTemplate,
  eventTombstoneTemplate,
  resolveTickets,
  sameEvent,
} from "@/lib/tickets";

export const TICKET_KINDS = [TICKETED_EVENT_KIND, TICKETED_EVENT_DRAFT_KIND];

/** The website that sells tickets for the project's events, if `config.json` gives it tickets. */
export function ticketsSiteOf(
  project: Pick<Project, "address">
): WebsiteConfig | undefined {
  return getConfig().websites.find(
    (website) => website.tickets && website.project === project.address
  );
}

/**
 * The table links the project's own pages take: its tickets' too, at
 * `/p/:project/tickets`, only when it sells them, so a "Tickets" table
 * elsewhere keeps its link.
 */
export function reservedTableSlugs(
  project: Pick<Project, "address">
): readonly string[] {
  return ticketsSiteOf(project)
    ? [...RESERVED_TABLE_SLUGS, "tickets"]
    : RESERVED_TABLE_SLUGS;
}

/** The time zone this browser is in, which a new event starts with. */
function localTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

/** The event as the store has it now, not as a screen last drew it. */
export function currentEvent(
  project: Project,
  id: string
): TicketedEvent | undefined {
  const events = eventStore.getByFilters({
    "#a": [project.address],
    kinds: TICKET_KINDS,
  });
  return resolveTickets(project, events).byId.get(id);
}

/** Starts an event as a draft. Its id is known at once, to open it. */
export function createEvent(project: Project): {
  id: string;
  saved: Promise<boolean>;
} {
  const id = newId();
  const saved = publish(
    eventTemplate(
      project,
      blankEvent(id, localTimeZone()),
      TICKETED_EVENT_DRAFT_KIND
    )
  );
  return { id, saved };
}

/**
 * Saves a change to the event's draft, made to the event as the store has
 * it when it's saved, so a teammate's change to another part a moment
 * before stays. A change that leaves it as it was saves nothing.
 */
export function updateEvent(
  project: Project,
  id: string,
  change: (fields: EventFields) => EventFields
): Promise<boolean> {
  const event = currentEvent(project, id);
  const version = event && currentVersion(event);
  if (!version) {
    return Promise.resolve(false);
  }
  const next = change(version);
  if (sameEvent(next, version)) {
    return Promise.resolve(true);
  }
  return publish(
    eventTemplate(project, next, TICKETED_EVENT_DRAFT_KIND),
    event.draft?.event
  );
}

/** Puts the event on sale as its draft has it, after its last version on sale, even one unpublishing it. */
export function publishEvent(
  project: Project,
  event: TicketedEvent
): Promise<boolean> {
  const version = currentVersion(event);
  if (!version) {
    return Promise.resolve(false);
  }
  return publish(
    eventTemplate(project, version, TICKETED_EVENT_KIND),
    event.publishedEvent
  );
}

/** Takes the event off sale. Its draft stays, to publish again. */
export function unpublishEvent(
  project: Project,
  event: TicketedEvent
): Promise<boolean> {
  return publish(
    eventTombstoneTemplate(project, event.id, TICKETED_EVENT_KIND),
    event.publishedEvent
  );
}

/** Takes the event off sale if it's on sale, and deletes its draft. */
export function deleteEvent(
  project: Project,
  event: TicketedEvent
): Promise<boolean[]> {
  return Promise.all([
    ...(event.published ? [unpublishEvent(project, event)] : []),
    publish(
      eventTombstoneTemplate(project, event.id, TICKETED_EVENT_DRAFT_KIND),
      event.draft?.event
    ),
  ]);
}
