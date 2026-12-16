/**
 * Events a website sells tickets for, set up in a project: when and where
 * each one is, its tickets and the add-ons offered with them, in every
 * language the website publishes. An event is one addressable event, saved
 * as a draft (30327) while it's set up and as the version on sale (30326) on
 * Publish, which is all the website's indexer reads. Orders, payments and
 * what's left to sell live on the website, not here.
 * No browser APIs here, so tests run it as is.
 */
import type { NostrEvent } from "applesauce-core/helpers/event";
import { getTagValue } from "applesauce-core/helpers/event";

import type { Template } from "@/lib/model";
import {
  addressOf,
  isDeleted,
  latestVersions,
  newId,
  PROJECT_KIND,
  TICKETED_EVENT_DRAFT_KIND,
  TICKETED_EVENT_KIND,
} from "@/lib/model";
import type { Project } from "@/lib/project";

export type TicketedEventKind =
  | typeof TICKETED_EVENT_KIND
  | typeof TICKETED_EVENT_DRAFT_KIND;

/**
 * What an event's prices are in. Sats are whole; the website shows buyers
 * what an amount in sats comes to in euros as they buy.
 */
export const TICKET_CURRENCIES = ["SATS", "EUR", "USD"] as const;
export type TicketCurrency = (typeof TICKET_CURRENCIES)[number];

/** The most of one add-on a ticket can come with. */
export const MAX_PER_TICKET = 99;

const ID = /^[0-9a-f]{16}$/u;
/** A wall-clock time in the event's time zone, as `<input type="datetime-local">` writes it. */
const LOCAL_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/u;
const WHOLE = /^\d+$/u;
/** Thousands with marks between them, not starting with a zero group, which reads as cents. */
const GROUPED = /^[1-9]\d{0,2}(?:[.,]\d{3})+$/u;
/** Spaces and marks people put between groups of digits. */
const GAPS = /[\s  '’_]/gu;
/** The currency's own signs and names, before or after an amount: another's isn't read. */
const SIGNS: Record<TicketCurrency, RegExp> = {
  EUR: /^(?:€|eur)|(?:€|eur)$/giu,
  SATS: /sats?$/giu,
  USD: /^(?:\$|usd)|(?:\$|usd)$/giu,
};
/** An amount with cents after the last mark: one or two digits. */
const CENTS =
  /^(?<units>\d+|[1-9]\d{0,2}(?:[.,]\d{3})+)[.,](?<cents>\d{1,2})$/u;

/** Text in each language, by ISO 639-1 code. A language not written is left out. */
export type Texts = Readonly<Record<string, string>>;

/** A kind of ticket the event sells, like General admission or VIP. */
export interface Ticket {
  /** Stays the same for good: the website's orders name it. */
  id: string;
  name: Texts;
  description: Texts;
  /** In the event's currency, as `parsePrice` writes it. Empty until set. */
  price: string;
  /** How many can be sold, if there's a limit. */
  capacity?: number;
  /** When it goes on sale and comes off, in the event's time zone, if not for as long as the event is published. */
  saleStart?: string;
  saleEnd?: string;
  /** The add-ons a buyer can pick with it, by id. */
  addons: string[];
}

/** Something a ticket can come with, like a workshop or dinner seats. */
export interface Addon {
  /** Stays the same for good: the website's orders name it. */
  id: string;
  name: Texts;
  description: Texts;
  price: string;
  /** How many can be sold across every ticket, if there's a limit. */
  capacity?: number;
  /** The most one ticket can come with, like 2 dinner seats. */
  perTicket: number;
}

export interface EventFields {
  id: string;
  title: Texts;
  description: Texts;
  /** Where it happens, as people should read it. */
  venue: string;
  /** When it starts and ends, in `timezone`, as `YYYY-MM-DDTHH:mm`. Empty until set. */
  start: string;
  end: string;
  /** An IANA time zone, like `Atlantic/Madeira`. */
  timezone: string;
  currency: TicketCurrency;
  /** How many tickets the event holds, of every kind together, if there's a limit. */
  capacity?: number;
  /** In the order the website lists them. */
  tickets: Ticket[];
  addons: Addon[];
}

export type EventVersion = EventFields & {
  /** Who saved this version. */
  author: string;
  updatedAt: number;
  event: NostrEvent;
};

/** Where an event stands with the website. */
export type EventStatus =
  /** Never published, or unpublished. */
  | "draft"
  | "published"
  /** Published, and changed since. */
  | "changed";

export interface TicketedEvent {
  id: string;
  /** The newest draft by a member, unless the event was deleted. */
  draft?: EventVersion;
  /** The newest version on sale by a member, unless it was unpublished. */
  published?: EventVersion;
  /**
   * The newest 30326 by a member, unpublishing included: the version the
   * next one replaces, so it always comes after it.
   */
  publishedEvent?: NostrEvent;
  /** When any of its versions last changed, in seconds. */
  updatedAt: number;
}

export interface TicketsContent {
  /** Every event, the one starting last first, and those without dates before them. */
  events: TicketedEvent[];
  byId: Map<string, TicketedEvent>;
}

export const EMPTY_TICKETS: TicketsContent = { byId: new Map(), events: [] };

function oneOf<T extends string>(
  options: readonly T[],
  value: string | undefined
): T | undefined {
  return options.find((option) => option === value);
}

/** A count of at least one, or none for no limit. */
function count(value: string | undefined): number | undefined {
  const parsed = value && WHOLE.test(value) ? Number(value) : Number.NaN;
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function localTime(value: string | undefined): string | undefined {
  return value && LOCAL_TIME.test(value) ? value : undefined;
}

/** The text in the language, without spaces around it, or nothing. */
export function textIn(texts: Texts, locale: string): string {
  return texts[locale]?.trim() || "";
}

/** The first text written, in the languages' order, for where one is enough. */
export function firstText(texts: Texts, locales: readonly string[]): string {
  for (const locale of locales) {
    const text = textIn(texts, locale);
    if (text) {
      return text;
    }
  }
  return (
    Object.values(texts)
      .find((text) => text.trim())
      ?.trim() ?? ""
  );
}

/** The texts with one language changed, and the language left out once empty. */
export function withText(texts: Texts, locale: string, text: string): Texts {
  const others = Object.entries(texts).filter(([each]) => each !== locale);
  return Object.fromEntries(text.trim() ? [...others, [locale, text]] : others);
}

/**
 * A price as someone typed it, as it's kept: whole sats, or euros or dollars
 * with cents after a point or a comma. Spaces, group marks and the
 * currency's own signs are let through. Nothing if it can't be read as one,
 * is negative, or names another currency.
 */
export function parsePrice(
  currency: TicketCurrency,
  typed: string
): string | undefined {
  const value = typed.replaceAll(GAPS, "").replaceAll(SIGNS[currency], "");
  if (WHOLE.test(value) || GROUPED.test(value)) {
    const whole = Number(value.replaceAll(/[.,]/gu, ""));
    return Number.isSafeInteger(whole) ? String(whole) : undefined;
  }
  if (currency === "SATS") {
    return undefined;
  }
  const cents = CENTS.exec(value)?.groups;
  if (!cents?.units || cents.cents === undefined) {
    return undefined;
  }
  const units = Number(cents.units.replaceAll(/[.,]/gu, ""));
  if (!Number.isSafeInteger(units)) {
    return undefined;
  }
  const hundredths = cents.cents.padEnd(2, "0");
  return hundredths === "00" ? String(units) : `${units}.${hundredths}`;
}

/** Whether the price is one `parsePrice` keeps for the currency: what the website can charge. */
export function isPrice(currency: TicketCurrency, price: string): boolean {
  return price !== "" && parsePrice(currency, price) === price;
}

/** An event with nothing set yet but its time zone, priced in sats. */
export function blankEvent(id: string, timezone: string): EventFields {
  return {
    addons: [],
    currency: "SATS",
    description: {},
    end: "",
    id,
    start: "",
    tickets: [],
    timezone,
    title: {},
    venue: "",
  };
}

/** A ticket to fill in, offered with every add-on the event has. */
export function newTicket(fields: Pick<EventFields, "addons">): Ticket {
  return {
    addons: fields.addons.map((addon) => addon.id),
    description: {},
    id: newId(),
    name: {},
    price: "",
  };
}

/** An add-on to fill in, one per ticket. */
export function newAddon(): Addon {
  return { description: {}, id: newId(), name: {}, perTicket: 1, price: "" };
}

/** The event with the ticket in place of the one with its id, or added after the others. */
export function withTicket(fields: EventFields, ticket: Ticket): EventFields {
  const known = fields.tickets.some((each) => each.id === ticket.id);
  return {
    ...fields,
    tickets: known
      ? fields.tickets.map((each) => (each.id === ticket.id ? ticket : each))
      : [...fields.tickets, ticket],
  };
}

export function withoutTicket(fields: EventFields, id: string): EventFields {
  return {
    ...fields,
    tickets: fields.tickets.filter((ticket) => ticket.id !== id),
  };
}

/**
 * The event with the add-on in place of the one with its id, or added after
 * the others, and offered with exactly the tickets named.
 */
export function withAddon(
  fields: EventFields,
  addon: Addon,
  offeredWith: readonly string[]
): EventFields {
  const known = fields.addons.some((each) => each.id === addon.id);
  const addons = known
    ? fields.addons.map((each) => (each.id === addon.id ? addon : each))
    : [...fields.addons, addon];
  return {
    ...fields,
    addons,
    tickets: fields.tickets.map((ticket) => ({
      ...ticket,
      // In the event's order, so saving it again changes nothing.
      addons: addons
        .filter((each) =>
          each.id === addon.id
            ? offeredWith.includes(ticket.id)
            : ticket.addons.includes(each.id)
        )
        .map((each) => each.id),
    })),
  };
}

/** The event without the add-on, which no ticket offers any more. */
export function withoutAddon(fields: EventFields, id: string): EventFields {
  return {
    ...fields,
    addons: fields.addons.filter((addon) => addon.id !== id),
    tickets: fields.tickets.map((ticket) => ({
      ...ticket,
      addons: ticket.addons.filter((each) => each !== id),
    })),
  };
}

/** The tickets offering the add-on, in the event's order. */
export function ticketsOffering(fields: EventFields, addon: string): Ticket[] {
  return fields.tickets.filter((ticket) => ticket.addons.includes(addon));
}

/** The add-ons the ticket offers, in the event's order. */
export function addonsOf(fields: EventFields, ticket: Ticket): Addon[] {
  return fields.addons.filter((addon) => ticket.addons.includes(addon.id));
}

/** One tag per language written: `[name, …ids, locale, …texts]`. */
function textTags(name: string, ids: string[], texts: Texts[]): string[][] {
  const locales = new Set(texts.flatMap((each) => Object.keys(each)));
  return [...locales].toSorted().flatMap((locale) => {
    const values = texts.map((each) => each[locale]?.trim() ?? "");
    return values.some(Boolean) ? [[name, ...ids, locale, ...values]] : [];
  });
}

/**
 * What the event says, as tags, in the order the website reads them: when
 * and where, its currency and limit, its texts, then each ticket and add-on
 * with theirs, and which add-ons each ticket offers.
 */
function contentTags(fields: EventFields): string[][] {
  const tags: string[][] = [];
  if (fields.start) {
    tags.push(["start", fields.start]);
  }
  if (fields.end) {
    tags.push(["end", fields.end]);
  }
  tags.push(["tzid", fields.timezone]);
  if (fields.venue.trim()) {
    tags.push(["location", fields.venue.trim()]);
  }
  tags.push(["currency", fields.currency]);
  if (fields.capacity !== undefined) {
    tags.push(["capacity", String(fields.capacity)]);
  }
  tags.push(...textTags("text", [], [fields.title, fields.description]));
  for (const ticket of fields.tickets) {
    tags.push(
      [
        "ticket",
        ticket.id,
        ticket.price,
        ticket.capacity === undefined ? "" : String(ticket.capacity),
        ticket.saleStart ?? "",
        ticket.saleEnd ?? "",
      ],
      ...textTags("ticket-text", [ticket.id], [ticket.name, ticket.description])
    );
  }
  for (const addon of fields.addons) {
    tags.push(
      [
        "addon",
        addon.id,
        addon.price,
        addon.capacity === undefined ? "" : String(addon.capacity),
        String(addon.perTicket),
      ],
      ...textTags("addon-text", [addon.id], [addon.name, addon.description])
    );
  }
  // In the event's order of add-ons, whatever order they were picked in.
  for (const ticket of fields.tickets) {
    for (const addon of fields.addons) {
      if (ticket.addons.includes(addon.id)) {
        tags.push(["offer", ticket.id, addon.id]);
      }
    }
  }
  return tags;
}

/** A version of the event: a draft as it's set up, or what the website sells. */
export function eventTemplate(
  project: Pick<Project, "address">,
  fields: EventFields,
  kind: TicketedEventKind
): Template {
  const title = firstText(fields.title, Object.keys(fields.title));
  return {
    content: "",
    kind,
    tags: [
      ["d", fields.id],
      ["a", project.address],
      ...contentTags(fields),
      ["alt", `Tickets for ${title || "an event"}`],
    ],
  };
}

/** Takes the event off the website (30326), or deletes its draft (30327). */
export function eventTombstoneTemplate(
  project: Pick<Project, "address">,
  id: string,
  kind: TicketedEventKind
): Template {
  return {
    content: "",
    kind,
    tags: [["d", id], ["a", project.address], ["deleted"]],
  };
}

/** A name and a description, or a title and a description, in each language. */
type TextPair = [Record<string, string>, Record<string, string>];

/**
 * Reads `[name, id, locale, first, second]` tags into texts by id, or
 * `[name, locale, first, second]` ones under no id.
 */
function readTexts(
  event: NostrEvent,
  name: string,
  keyed: boolean
): Map<string, TextPair> {
  const byKey = new Map<string, TextPair>();
  for (const [tag, ...values] of event.tags) {
    const [key = "", locale, first, second] = keyed ? values : ["", ...values];
    if (tag !== name || !locale) {
      continue;
    }
    const texts = byKey.get(key) ?? [{}, {}];
    if (first) {
      texts[0][locale] = first;
    }
    if (second) {
      texts[1][locale] = second;
    }
    byKey.set(key, texts);
  }
  return byKey;
}

/** The add-ons each ticket offers, by ticket id. */
function readOffers(event: NostrEvent): Map<string, Set<string>> {
  const offers = new Map<string, Set<string>>();
  for (const [name, ticket, addon] of event.tags) {
    if (name === "offer" && ticket && addon) {
      offers.set(ticket, (offers.get(ticket) ?? new Set()).add(addon));
    }
  }
  return offers;
}

function readTicket(
  [, id = "", price = "", capacity, saleStart, saleEnd]: string[],
  [name, description]: TextPair,
  offers: ReadonlySet<string>
): Ticket {
  return {
    addons: [...offers],
    capacity: count(capacity),
    description,
    id,
    name,
    price,
    saleEnd: localTime(saleEnd),
    saleStart: localTime(saleStart),
  };
}

function readAddon(
  [, id = "", price = "", capacity, perTicket]: string[],
  [name, description]: TextPair
): Addon {
  return {
    capacity: count(capacity),
    description,
    id,
    name,
    perTicket: Math.min(count(perTicket) ?? 1, MAX_PER_TICKET),
    price,
  };
}

/**
 * The tickets and add-ons, in their tags' order: the first tag with an id
 * counts. Tickets offer only add-ons the event has.
 */
function readItems(event: NostrEvent): Pick<EventFields, "tickets" | "addons"> {
  const ticketTexts = readTexts(event, "ticket-text", true);
  const addonTexts = readTexts(event, "addon-text", true);
  const offers = readOffers(event);
  const seen = new Set<string>();
  const tickets: Ticket[] = [];
  const addons: Addon[] = [];
  for (const tag of event.tags) {
    const [name, id] = tag;
    if (!(id && ID.test(id)) || seen.has(id)) {
      continue;
    }
    if (name === "ticket") {
      seen.add(id);
      tickets.push(
        readTicket(
          tag,
          ticketTexts.get(id) ?? [{}, {}],
          offers.get(id) ?? new Set()
        )
      );
    } else if (name === "addon") {
      seen.add(id);
      addons.push(readAddon(tag, addonTexts.get(id) ?? [{}, {}]));
    }
  }
  const known = new Set(addons.map((addon) => addon.id));
  return {
    addons,
    tickets: tickets.map((ticket) => ({
      ...ticket,
      addons: ticket.addons.filter((addon) => known.has(addon)),
    })),
  };
}

/** The event as one of its versions says it. */
export function parseEventVersion(event: NostrEvent): EventVersion | undefined {
  const id = getTagValue(event, "d");
  if (!(id && ID.test(id))) {
    return undefined;
  }
  const [title, description] = readTexts(event, "text", false).get("") ?? [
    {},
    {},
  ];
  return {
    ...readItems(event),
    author: event.pubkey,
    capacity: count(getTagValue(event, "capacity")),
    currency:
      oneOf(TICKET_CURRENCIES, getTagValue(event, "currency")) ?? "SATS",
    description,
    end: localTime(getTagValue(event, "end")) ?? "",
    event,
    id,
    start: localTime(getTagValue(event, "start")) ?? "",
    timezone: getTagValue(event, "tzid") || "UTC",
    title,
    updatedAt: event.created_at,
    venue: getTagValue(event, "location") ?? "",
  };
}

/** The version people edit: the draft, or else what's on sale. */
export function currentVersion(event: TicketedEvent): EventVersion | undefined {
  return event.draft ?? event.published;
}

/** Whether two versions say the same, as the website would read them. */
export function sameEvent(a: EventFields, b: EventFields): boolean {
  return JSON.stringify(contentTags(a)) === JSON.stringify(contentTags(b));
}

export function eventStatus(event: TicketedEvent): EventStatus {
  if (!event.published) {
    return "draft";
  }
  return event.draft && !sameEvent(event.draft, event.published)
    ? "changed"
    : "published";
}

/** Every text of the event: its own, then each ticket's and add-on's. */
function everyText(fields: EventFields): Texts[] {
  return [
    fields.title,
    fields.description,
    ...fields.tickets.flatMap((ticket) => [ticket.name, ticket.description]),
    ...fields.addons.flatMap((addon) => [addon.name, addon.description]),
  ];
}

/**
 * How many texts written in the main language each other language lacks.
 * The website shows those in the main language instead.
 */
export function missingTexts(
  fields: EventFields,
  locales: readonly string[]
): Map<string, number> {
  const [main, ...others] = locales;
  const missing = new Map<string, number>();
  if (!main) {
    return missing;
  }
  for (const texts of everyText(fields)) {
    if (!textIn(texts, main)) {
      continue;
    }
    for (const locale of others) {
      if (!textIn(texts, locale)) {
        missing.set(locale, (missing.get(locale) ?? 0) + 1);
      }
    }
  }
  return missing;
}

/** What's wrong with one ticket or add-on before it can go on sale, if anything. */
function itemProblem(
  fields: EventFields,
  item: Pick<Ticket, "name" | "price" | "saleStart" | "saleEnd">,
  what: string,
  main: string
): string | undefined {
  const name = textIn(item.name, main);
  if (!name) {
    return `Give every ${what} a name.`;
  }
  if (!item.price) {
    return `Give “${name}” a price.`;
  }
  if (!isPrice(fields.currency, item.price)) {
    return fields.currency === "SATS"
      ? `Give “${name}” a price in whole sats.`
      : `Check the price of “${name}”.`;
  }
  if (item.saleStart && item.saleEnd && item.saleEnd <= item.saleStart) {
    return `“${name}” has to come off sale after it goes on sale.`;
  }
  return undefined;
}

/**
 * What the event needs before it can go on sale: a name in the main
 * language, when it starts and ends, and at least one ticket, each ticket
 * and add-on with a name and a price.
 */
export function publishProblem(
  fields: EventFields,
  locales: readonly string[]
): string | undefined {
  const [main = ""] = locales;
  if (!textIn(fields.title, main)) {
    return "Give the event a name first.";
  }
  if (!(fields.start && fields.end)) {
    return "Set when the event starts and ends.";
  }
  if (fields.end <= fields.start) {
    return "The event has to end after it starts.";
  }
  if (fields.tickets.length === 0) {
    return "Add a ticket first.";
  }
  for (const ticket of fields.tickets) {
    const problem = itemProblem(fields, ticket, "ticket", main);
    if (problem) {
      return problem;
    }
  }
  for (const addon of fields.addons) {
    const problem = itemProblem(fields, addon, "add-on", main);
    if (problem) {
      return problem;
    }
  }
  return undefined;
}

function ofProject(project: Project) {
  const members = new Set(project.members);
  return (event: NostrEvent) =>
    members.has(event.pubkey) &&
    addressOf(event, PROJECT_KIND) === project.address;
}

/** A version unless it deletes the event or takes it off sale. */
function liveVersion(event: NostrEvent | undefined): EventVersion | undefined {
  return event && !isDeleted(event) ? parseEventVersion(event) : undefined;
}

/**
 * The project's events, resolved across every member's versions: for each,
 * the newest draft and the newest version on sale whose author is a member
 * and which names the project.
 */
export function resolveTickets(
  project: Project,
  events: NostrEvent[]
): TicketsContent {
  const own = events.filter(ofProject(project));
  const members = new Set(project.members);
  const drafts = latestVersions(own, TICKETED_EVENT_DRAFT_KIND, members);
  const published = latestVersions(own, TICKETED_EVENT_KIND, members);
  const byId = new Map<string, TicketedEvent>();
  for (const id of new Set([...drafts.keys(), ...published.keys()])) {
    const draft = liveVersion(drafts.get(id));
    const publishedEvent = published.get(id);
    const live = liveVersion(publishedEvent);
    if (!(draft || live)) {
      continue;
    }
    byId.set(id, {
      draft,
      id,
      published: live,
      publishedEvent,
      updatedAt: Math.max(draft?.updatedAt ?? 0, live?.updatedAt ?? 0),
    });
  }
  const startOf = (event: TicketedEvent) => currentVersion(event)?.start ?? "";
  const sorted = [...byId.values()].toSorted(
    (a, b) =>
      // Not dated yet first: they're the ones being set up.
      Number(Boolean(startOf(a))) - Number(Boolean(startOf(b))) ||
      startOf(b).localeCompare(startOf(a)) ||
      b.updatedAt - a.updatedAt ||
      a.id.localeCompare(b.id)
  );
  return { byId, events: sorted };
}
