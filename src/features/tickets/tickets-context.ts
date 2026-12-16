import { format, isSameDay, isSameMonth, isSameYear, parseISO } from "date-fns";

import type { WebsiteConfig } from "@/config";
import { formatCurrency } from "@/lib/crm-values";
import type { Project } from "@/lib/project";
import { slugify } from "@/lib/project";
import type {
  EventFields,
  EventStatus,
  TicketCurrency,
  TicketedEvent,
} from "@/lib/tickets";
import { currentVersion, firstText, isPrice } from "@/lib/tickets";

/** Where a project's ticketed events live, after its tables: `/p/:project/tickets`. */
export const TICKETS_SEGMENT = "tickets";

const EVENT_ID = /(?:^|-)(?<id>[0-9a-f]{16})$/u;

const LANGUAGE_NAMES = new Intl.DisplayNames(["en"], { type: "language" });

export const STATUS_LABELS: Record<EventStatus, string> = {
  changed: "Changes not published",
  draft: "Draft",
  published: "Published",
};

/** A status as a dot's color: grey for drafts, green once published, amber with changes waiting. */
export const STATUS_DOTS: Record<EventStatus, string> = {
  changed: "bg-amber-500",
  draft: "bg-muted-foreground/40",
  published: "bg-emerald-500",
};

export const CURRENCY_LABELS: Record<TicketCurrency, string> = {
  EUR: "Euros",
  SATS: "Sats",
  USD: "US dollars",
};

/** What an amount is in, shown beside a price as it's typed. */
export const CURRENCY_UNITS: Record<TicketCurrency, string> = {
  EUR: "EUR",
  SATS: "sats",
  USD: "USD",
};

export function ticketsPath(project: Pick<Project, "slug">): string {
  return `/p/${project.slug}/${TICKETS_SEGMENT}`;
}

/** The event's link: its name for people to read, then its id, which is what counts. */
export function eventPath(
  project: Pick<Project, "slug">,
  event: Pick<TicketedEvent, "id">,
  name = ""
): string {
  const slug = slugify(name);
  return `${ticketsPath(project)}/${slug ? `${slug}-` : ""}${event.id}`;
}

/** The event id at the end of an event link, whatever name came before it. */
export function parseEventParam(param: string): string | undefined {
  return EVENT_ID.exec(param.toLowerCase())?.groups?.id;
}

/** A language's name in English, like "Portuguese" for `pt`. */
export function languageName(locale: string): string {
  return LANGUAGE_NAMES.of(locale) ?? locale.toUpperCase();
}

/** The name an event goes by in the app: the website's main language first. */
export function eventName(
  event: TicketedEvent,
  website: Pick<WebsiteConfig, "locales">
): string {
  const version = currentVersion(event);
  return version ? firstText(version.title, website.locales) : "";
}

/** A price as buyers read it: free, or the amount in the event's currency. */
export function formatPrice(price: string, currency: TicketCurrency): string {
  if (!isPrice(currency, price)) {
    return price ? `${price} ${CURRENCY_UNITS[currency]}` : "No price";
  }
  const amount = Number(price);
  return amount === 0 ? "Free" : formatCurrency(amount, currency);
}

/** A wall-clock time as the event has it, read as is wherever the browser is. */
function wallClock(value: string): Date {
  return parseISO(value);
}

/** When an event happens, as short as reads clearly: "Mar 1 – 3, 2027". Only its start while it ends before that. */
export function formatWhen({
  start,
  end,
}: Pick<EventFields, "start" | "end">): string {
  if (!start) {
    return "";
  }
  const from = wallClock(start);
  const to = end ? wallClock(end) : undefined;
  if (!to || to <= from || isSameDay(from, to)) {
    return format(from, "MMM d, yyyy");
  }
  if (isSameMonth(from, to)) {
    return `${format(from, "MMM d")} – ${format(to, "d, yyyy")}`;
  }
  if (isSameYear(from, to)) {
    return `${format(from, "MMM d")} – ${format(to, "MMM d, yyyy")}`;
  }
  return `${format(from, "MMM d, yyyy")} – ${format(to, "MMM d, yyyy")}`;
}

/** A moment in the event's time zone, in full: "Mar 1, 2027, 9:00 AM". */
export function formatMoment(value: string): string {
  return value ? format(wallClock(value), "PPp") : "";
}

/** A time zone by its place, as people look for it: "Madeira" for `Atlantic/Madeira`. */
export function zoneCity(zone: string): string {
  return (zone.split("/").at(-1) ?? zone).replaceAll("_", " ");
}

/** A time zone as a list shows it, its place first to type to: "Buenos Aires, Argentina". */
export function zoneLabel(zone: string): string {
  const parts = zone.split("/");
  const region = parts.length > 1 ? parts.at(-2) : undefined;
  return region
    ? `${zoneCity(zone)}, ${region.replaceAll("_", " ")}`
    : zoneCity(zone);
}
