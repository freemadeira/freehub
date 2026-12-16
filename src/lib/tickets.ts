/**
 * Events a website sells tickets for, set up in a project: when and where
 * each one is, its tickets and the add-ons offered with them, what checkout
 * asks, the voucher codes it takes, in every language the website
 * publishes. An event is one addressable event, saved as a draft (30327)
 * while it's set up and as the version on sale (30326) on Publish, which is
 * all the website's indexer reads. Orders, payments, what's left to sell and
 * how often each code was used live on the website, not here.
 * No browser APIs here, so tests run it as is.
 */
import type { NostrEvent } from "applesauce-core/helpers/event";
import { getTagValue } from "applesauce-core/helpers/event";

import type { ImageMeta } from "@/lib/blog";
import { imetaTag, parseImeta } from "@/lib/blog";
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

/** What checkout can ask: words typed, one of a few choices, or yes or no. */
export const QUESTION_TYPES = ["text", "choice", "yes-no"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

/** What a voucher takes off: the whole price, a share of it, or an amount. */
export const DISCOUNT_KINDS = ["free", "percent", "amount"] as const;
export type DiscountKind = (typeof DISCOUNT_KINDS)[number];

/**
 * The most codes one event gives out, every voucher together: plenty for a
 * conference, with one code good for many tickets for a public discount, and
 * few enough to keep the event small enough for the relay to take.
 */
export const MAX_CODES = 500;

const ID = /^[0-9a-f]{16}$/u;
/** A wall-clock time in the event's time zone, as `<input type="datetime-local">` writes it. */
const LOCAL_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/u;
const WHOLE = /^\d+$/u;
/** Thousands with marks between them, not starting with a zero group, which reads as cents. */
const GROUPED = /^[1-9]\d{0,2}(?:[.,]\d{3})+$/u;
/** Spaces and marks people put between groups of digits. */
const GAPS = /[\s  '’_]/gu;
/** The currency's own signs and names, before or after an amount: another's isn't read. */
const SIGNS: Record<TicketCurrency, RegExp> = {
  EUR: /^(?:€|eur)|(?:€|eur)$/giu,
  SATS: /sats?$/giu,
  USD: /^(?:\$|usd)|(?:\$|usd)$/giu,
};
/** An amount with cents after the last mark: one or two digits. */
const CENTS =
  /^(?<units>\d+|[1-9]\d{0,2}(?:[.,]\d{3})+)[.,](?<cents>\d{1,2})$/u;
/** A percentage, with up to two decimals after a point or a comma. */
const RATE = /^(?<whole>\d{1,3})(?:[.,](?<decimals>\d{1,2}))?$/u;
/** A voucher code: capital letters, digits and hyphens inside, 4 to 32 of them. */
const CODE = /^[A-Z0-9][A-Z0-9-]{2,30}[A-Z0-9]$/u;
/** The letters codes are made of: none that read like another, like 0 and O. */
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** Enough of an email address to send to. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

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
  /** The fewest and the most one order can have, if there's a limit. */
  minPerOrder?: number;
  maxPerOrder?: number;
  /** Its VAT rate, as `parseRate` writes it, if not the event's. */
  vat?: string;
  /** Shown, but not sold for now. */
  paused: boolean;
  /** Sold only with a voucher for it, and not shown without one. */
  voucherOnly: boolean;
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
  /** Its VAT rate, as `parseRate` writes it, if not the event's. */
  vat?: string;
}

/** One of a choice's answers. */
export interface QuestionOption {
  id: string;
  label: Texts;
}

/**
 * Something checkout asks for each ticket or add-on it's for, besides the
 * name and email it always asks for each ticket.
 */
export interface Question {
  id: string;
  label: Texts;
  type: QuestionType;
  /** A choice's answers, in the order they're shown. */
  options: QuestionOption[];
  required: boolean;
  /** The tickets and add-ons it's asked for, by id. */
  items: string[];
}

/** Codes that take something off tickets, given out together, like to speakers. */
export interface Voucher {
  id: string;
  /** What the team calls them, like Speakers. Buyers don't see it. */
  name: string;
  discount: DiscountKind;
  /** The percentage, or the amount in the event's currency. Empty when free. */
  value: string;
  /** The tickets it's for, by id: the only way to buy those sold only with a voucher. */
  tickets: string[];
  /** How many tickets each code can be used for. */
  uses: number;
  /** Until when the codes work, in the event's time zone, if not for as long as the event is on sale. */
  validUntil?: string;
  codes: string[];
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
  /** The VAT rate its prices include, as `parseRate` writes it, if set. */
  vat?: string;
  /** The picture the website shows for it, on the website's media server. */
  cover?: ImageMeta;
  /** What the cover shows, for people who can't see it. */
  coverAlt: Texts;
  /** What a ticket gets you, shown before buying. */
  included: Texts;
  refundPolicy: Texts;
  /** Where buyers write with questions. */
  contact: string;
  /** In the order the website lists them. */
  tickets: Ticket[];
  addons: Addon[];
  questions: Question[];
  vouchers: Voucher[];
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

/**
 * A percentage as someone typed it, as it's kept: from 0 to 100, with up to
 * two decimals after a point and no zeros after them, like "22" or "5.5".
 * A % sign and spaces are let through. Nothing if it can't be read as one.
 */
export function parseRate(typed: string): string | undefined {
  const parts = RATE.exec(typed.replaceAll(/[\s%]/gu, ""))?.groups;
  if (!parts?.whole) {
    return undefined;
  }
  const whole = Number(parts.whole);
  const decimals = (parts.decimals ?? "").padEnd(2, "0").replace(/0+$/u, "");
  if (whole > 100 || (whole === 100 && decimals)) {
    return undefined;
  }
  return decimals ? `${whole}.${decimals}` : String(whole);
}

/** Whether the rate is one `parseRate` keeps. */
export function isRate(rate: string): boolean {
  return rate !== "" && parseRate(rate) === rate;
}

/** A code as someone typed it, as it's kept: in capitals, without spaces around it. */
export function cleanCode(typed: string): string {
  return typed.trim().toUpperCase();
}

export function isCode(code: string): boolean {
  return CODE.test(code);
}

/**
 * New codes, none of them among those taken: two groups of four letters
 * and digits that don't read like one another, like `K7QX-3MPA`.
 */
export function newCodes(wanted: number, taken: ReadonlySet<string>): string[] {
  const made = new Set<string>();
  while (made.size < wanted) {
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    // 32 letters, so each byte picks one as likely as another.
    const letters = Array.from(
      bytes,
      (byte) => CODE_LETTERS[byte % CODE_LETTERS.length]
    ).join("");
    const code = `${letters.slice(0, 4)}-${letters.slice(4)}`;
    if (!taken.has(code)) {
      made.add(code);
    }
  }
  return [...made];
}

export function isEmail(value: string): boolean {
  return EMAIL.test(value);
}

/** An event with nothing set yet but its time zone, priced in sats. */
export function blankEvent(id: string, timezone: string): EventFields {
  return {
    addons: [],
    contact: "",
    coverAlt: {},
    currency: "SATS",
    description: {},
    end: "",
    id,
    included: {},
    questions: [],
    refundPolicy: {},
    start: "",
    tickets: [],
    timezone,
    title: {},
    venue: "",
    vouchers: [],
  };
}

/** A ticket to fill in, offered with every add-on the event has. */
export function newTicket(fields: Pick<EventFields, "addons">): Ticket {
  return {
    addons: fields.addons.map((addon) => addon.id),
    description: {},
    id: newId(),
    name: {},
    paused: false,
    price: "",
    voucherOnly: false,
  };
}

/** An add-on to fill in, one per ticket. */
export function newAddon(): Addon {
  return { description: {}, id: newId(), name: {}, perTicket: 1, price: "" };
}

/** A question to fill in, typed into, asked with every ticket. */
export function newQuestion(fields: Pick<EventFields, "tickets">): Question {
  return {
    id: newId(),
    items: fields.tickets.map((ticket) => ticket.id),
    label: {},
    options: [],
    required: false,
    type: "text",
  };
}

/** A choice's answer to fill in. */
export function newOption(): QuestionOption {
  return { id: newId(), label: {} };
}

/** Vouchers to fill in, free, once per code, for every ticket. */
/** A voucher to fill in: free, for the tickets given, which are none unless picked. */
export function newVoucher(
  tickets: readonly string[] = [],
  name = ""
): Voucher {
  return {
    codes: [],
    discount: "free",
    id: newId(),
    name,
    tickets: [...tickets],
    uses: 1,
    value: "",
  };
}

/** The list with the item in place of the one with its id, or added after the others. */
function withItem<T extends { id: string }>(list: readonly T[], item: T): T[] {
  return list.some((each) => each.id === item.id)
    ? list.map((each) => (each.id === item.id ? item : each))
    : [...list, item];
}

/**
 * The items in the order of the ids given, as a list dragged into order
 * names them; any not named stay, after them, as they were.
 */
export function inOrder<T extends { id: string }>(
  items: readonly T[],
  ids: readonly string[]
): T[] {
  const place = new Map(ids.map((id, index) => [id, index]));
  const last = ids.length;
  return items
    .map((item, index) => ({ at: place.get(item.id) ?? last + index, item }))
    .toSorted((a, b) => a.at - b.at)
    .map(({ item }) => item);
}

/** The event with the ticket in place of the one with its id, or added after the others. */
export function withTicket(fields: EventFields, ticket: Ticket): EventFields {
  return { ...fields, tickets: withItem(fields.tickets, ticket) };
}

/** The event without the ticket, which no question or voucher names any more. */
export function withoutTicket(fields: EventFields, id: string): EventFields {
  return {
    ...fields,
    questions: fields.questions.map((question) => ({
      ...question,
      items: question.items.filter((each) => each !== id),
    })),
    tickets: fields.tickets.filter((ticket) => ticket.id !== id),
    vouchers: fields.vouchers.map((voucher) => ({
      ...voucher,
      tickets: voucher.tickets.filter((each) => each !== id),
    })),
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
  const addons = withItem(fields.addons, addon);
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

/** The event without the add-on, which no ticket offers and no question names any more. */
export function withoutAddon(fields: EventFields, id: string): EventFields {
  return {
    ...fields,
    addons: fields.addons.filter((addon) => addon.id !== id),
    questions: fields.questions.map((question) => ({
      ...question,
      items: question.items.filter((each) => each !== id),
    })),
    tickets: fields.tickets.map((ticket) => ({
      ...ticket,
      addons: ticket.addons.filter((each) => each !== id),
    })),
  };
}

export function withQuestion(
  fields: EventFields,
  question: Question
): EventFields {
  return { ...fields, questions: withItem(fields.questions, question) };
}

export function withoutQuestion(fields: EventFields, id: string): EventFields {
  return {
    ...fields,
    questions: fields.questions.filter((question) => question.id !== id),
  };
}

export function withVoucher(
  fields: EventFields,
  voucher: Voucher
): EventFields {
  return { ...fields, vouchers: withItem(fields.vouchers, voucher) };
}

export function withoutVoucher(fields: EventFields, id: string): EventFields {
  return {
    ...fields,
    vouchers: fields.vouchers.filter((voucher) => voucher.id !== id),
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

/** The vouchers for the ticket, in the event's order. */
export function vouchersFor(fields: EventFields, ticket: string): Voucher[] {
  return fields.vouchers.filter((voucher) => voucher.tickets.includes(ticket));
}

/** Whether a price is set and not free: what changing the currency changes. */
export function charged(item: Pick<Ticket | Addon, "price">): boolean {
  return item.price !== "" && item.price !== "0";
}

/** Whether a voucher takes an amount off, which is in the event's currency. */
export function amountOff(
  voucher: Pick<Voucher, "discount" | "value">
): boolean {
  return voucher.discount === "amount" && voucher.value !== "";
}

/** Whether anything is priced in the event's currency: a ticket, an add-on or an amount off. */
export function pricedIn(fields: EventFields): boolean {
  return (
    [...fields.tickets, ...fields.addons].some(charged) ||
    fields.vouchers.some(amountOff)
  );
}

/** The item with its price cleared, unless it's free. */
function cleared<T extends Ticket | Addon>(item: T): T {
  return charged(item) ? { ...item, price: "" } : item;
}

/**
 * The event in another currency, its prices and amounts off cleared to set
 * again, free ones and percentages kept.
 */
export function inCurrency(
  fields: EventFields,
  currency: TicketCurrency
): EventFields {
  return {
    ...fields,
    addons: fields.addons.map(cleared),
    currency,
    tickets: fields.tickets.map(cleared),
    vouchers: fields.vouchers.map((voucher) =>
      amountOff(voucher) ? { ...voucher, value: "" } : voucher
    ),
  };
}

/** Every code of the event's vouchers but the one's named, to make new ones apart from. */
export function codesBesides(
  fields: EventFields,
  voucher: string
): Set<string> {
  return new Set(
    fields.vouchers
      .filter((each) => each.id !== voucher)
      .flatMap((each) => each.codes)
  );
}

/** One tag per language written: `[name, …ids, locale, …texts]`. */
function textTags(name: string, ids: string[], texts: Texts[]): string[][] {
  const locales = new Set(texts.flatMap((each) => Object.keys(each)));
  return [...locales].toSorted().flatMap((locale) => {
    const values = texts.map((each) => each[locale]?.trim() ?? "");
    return values.some(Boolean) ? [[name, ...ids, locale, ...values]] : [];
  });
}

function countValue(value: number | undefined): string {
  return value === undefined ? "" : String(value);
}

/** When and where, its currency, limits, VAT and cover, and how to reach whoever runs it. */
function eventTags(fields: EventFields): string[][] {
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
  if (fields.vat) {
    tags.push(["vat", fields.vat]);
  }
  if (fields.contact.trim()) {
    tags.push(["contact", fields.contact.trim()]);
  }
  if (fields.cover) {
    tags.push(["image", fields.cover.url], imetaTag(fields.cover));
  }
  tags.push(
    ...textTags("text", [], [fields.title, fields.description]),
    ...textTags("included", [], [fields.included]),
    ...textTags("refund-policy", [], [fields.refundPolicy])
  );
  if (fields.cover) {
    tags.push(...textTags("image-alt", [], [fields.coverAlt]));
  }
  return tags;
}

function ticketTags(fields: EventFields): string[][] {
  return fields.tickets.flatMap((ticket) => [
    [
      "ticket",
      ticket.id,
      ticket.price,
      countValue(ticket.capacity),
      ticket.saleStart ?? "",
      ticket.saleEnd ?? "",
      countValue(ticket.minPerOrder),
      countValue(ticket.maxPerOrder),
      ticket.vat ?? "",
    ],
    ...textTags("ticket-text", [ticket.id], [ticket.name, ticket.description]),
    ...(ticket.paused ? [["paused", ticket.id]] : []),
    ...(ticket.voucherOnly ? [["voucher-only", ticket.id]] : []),
  ]);
}

function addonTags(fields: EventFields): string[][] {
  return fields.addons.flatMap((addon) => [
    [
      "addon",
      addon.id,
      addon.price,
      countValue(addon.capacity),
      String(addon.perTicket),
      addon.vat ?? "",
    ],
    ...textTags("addon-text", [addon.id], [addon.name, addon.description]),
  ]);
}

/** Which add-ons each ticket offers, in the event's order of add-ons, whatever order they were picked in. */
function offerTags(fields: EventFields): string[][] {
  return fields.tickets.flatMap((ticket) =>
    fields.addons
      .filter((addon) => ticket.addons.includes(addon.id))
      .map((addon) => ["offer", ticket.id, addon.id])
  );
}

/** Each question, its answers, and what it's asked for, in the event's order of items. */
function questionTags(fields: EventFields): string[][] {
  const items = [...fields.tickets, ...fields.addons].map((item) => item.id);
  return fields.questions.flatMap((question) => [
    [
      "question",
      question.id,
      question.type,
      question.required ? "required" : "",
    ],
    ...textTags("question-text", [question.id], [question.label]),
    ...(question.type === "choice"
      ? question.options.flatMap((option) => [
          ["choice", question.id, option.id],
          ...textTags("choice-text", [option.id], [option.label]),
        ])
      : []),
    ...items
      .filter((item) => question.items.includes(item))
      .map((item) => ["ask", question.id, item]),
  ]);
}

/** Each voucher, the tickets it's for, in the event's order, and its codes. */
function voucherTags(fields: EventFields): string[][] {
  return fields.vouchers.flatMap((voucher) => [
    [
      "voucher",
      voucher.id,
      voucher.name.trim(),
      voucher.discount,
      voucher.discount === "free" ? "" : voucher.value,
      String(voucher.uses),
      voucher.validUntil ?? "",
    ],
    ...fields.tickets
      .filter((ticket) => voucher.tickets.includes(ticket.id))
      .map((ticket) => ["voucher-ticket", voucher.id, ticket.id]),
    ...voucher.codes.map((code) => ["code", voucher.id, code]),
  ]);
}

/**
 * What the event says, as tags, in the order the website reads them: about
 * the event, then each ticket and add-on with their texts, which add-ons
 * each ticket offers, what checkout asks, and the vouchers.
 */
function contentTags(fields: EventFields): string[][] {
  return [
    ...eventTags(fields),
    ...ticketTags(fields),
    ...addonTags(fields),
    ...offerTags(fields),
    ...questionTags(fields),
    ...voucherTags(fields),
  ];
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

/** The texts of a tag kind with one text and no id, like `included`. */
function readText(event: NostrEvent, name: string): Texts {
  return readTexts(event, name, false).get("")?.[0] ?? {};
}

/** The values of `[name, key, value]` tags, by key, in their order, each once. */
function readPairs(event: NostrEvent, name: string): Map<string, Set<string>> {
  const pairs = new Map<string, Set<string>>();
  for (const [tag, key, value] of event.tags) {
    if (tag === name && key && value) {
      pairs.set(key, (pairs.get(key) ?? new Set()).add(value));
    }
  }
  return pairs;
}

/** The ids `[name, id]` tags flag, like the paused tickets. */
function readFlags(event: NostrEvent, name: string): Set<string> {
  return new Set(
    event.tags.flatMap(([tag, id]) => (tag === name && id ? [id] : []))
  );
}

function readRate(value: string | undefined): string | undefined {
  return value && isRate(value) ? value : undefined;
}

/** The first tag of each kind named with a proper id that hasn't come before. */
function taggedOnce(event: NostrEvent, names: readonly string[]): string[][] {
  const seen = new Set<string>();
  return event.tags.filter(([name = "", id]) => {
    if (!(names.includes(name) && id && ID.test(id)) || seen.has(id)) {
      return false;
    }
    seen.add(id);
    return true;
  });
}

function readTicket(
  [
    ,
    id = "",
    price = "",
    capacity,
    saleStart,
    saleEnd,
    min,
    max,
    vat,
  ]: string[],
  [name, description]: TextPair,
  offers: ReadonlySet<string>,
  flags: { paused: ReadonlySet<string>; voucherOnly: ReadonlySet<string> }
): Ticket {
  return {
    addons: [...offers],
    capacity: count(capacity),
    description,
    id,
    maxPerOrder: count(max),
    minPerOrder: count(min),
    name,
    paused: flags.paused.has(id),
    price,
    saleEnd: localTime(saleEnd),
    saleStart: localTime(saleStart),
    vat: readRate(vat),
    voucherOnly: flags.voucherOnly.has(id),
  };
}

function readAddon(
  [, id = "", price = "", capacity, perTicket, vat]: string[],
  [name, description]: TextPair
): Addon {
  return {
    capacity: count(capacity),
    description,
    id,
    name,
    perTicket: Math.min(count(perTicket) ?? 1, MAX_PER_TICKET),
    price,
    vat: readRate(vat),
  };
}

/**
 * The tickets and add-ons, in their tags' order: the first tag with an id
 * counts. Tickets offer only add-ons the event has.
 */
function readItems(event: NostrEvent): Pick<EventFields, "tickets" | "addons"> {
  const ticketTexts = readTexts(event, "ticket-text", true);
  const addonTexts = readTexts(event, "addon-text", true);
  const offers = readPairs(event, "offer");
  const flags = {
    paused: readFlags(event, "paused"),
    voucherOnly: readFlags(event, "voucher-only"),
  };
  const tickets: Ticket[] = [];
  const addons: Addon[] = [];
  for (const tag of taggedOnce(event, ["ticket", "addon"])) {
    const [name, id = ""] = tag;
    if (name === "ticket") {
      tickets.push(
        readTicket(
          tag,
          ticketTexts.get(id) ?? [{}, {}],
          offers.get(id) ?? new Set(),
          flags
        )
      );
    } else {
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

/** What checkout asks, asked only for tickets and add-ons the event has. */
function readQuestions(event: NostrEvent, items: Set<string>): Question[] {
  const labels = readTexts(event, "question-text", true);
  const optionLabels = readTexts(event, "choice-text", true);
  const choices = readPairs(event, "choice");
  const asks = readPairs(event, "ask");
  return taggedOnce(event, ["question"]).map(([, id = "", type, required]) => ({
    id,
    items: [...(asks.get(id) ?? [])].filter((item) => items.has(item)),
    label: labels.get(id)?.[0] ?? {},
    options: [...(choices.get(id) ?? [])]
      .filter((option) => ID.test(option))
      .map((option) => ({
        id: option,
        label: optionLabels.get(option)?.[0] ?? {},
      })),
    required: required === "required",
    type: oneOf(QUESTION_TYPES, type) ?? "text",
  }));
}

/** The vouchers, for tickets the event has, with each code once. */
function readVouchers(event: NostrEvent, tickets: Set<string>): Voucher[] {
  const forTickets = readPairs(event, "voucher-ticket");
  const codes = readPairs(event, "code");
  return taggedOnce(event, ["voucher"]).map(
    ([, id = "", name = "", discount, value = "", uses, validUntil]) => {
      const kind = oneOf(DISCOUNT_KINDS, discount) ?? "free";
      return {
        codes: [...(codes.get(id) ?? [])].filter(isCode),
        discount: kind,
        id,
        name,
        tickets: [...(forTickets.get(id) ?? [])].filter((ticket) =>
          tickets.has(ticket)
        ),
        uses: count(uses) ?? 1,
        validUntil: localTime(validUntil),
        value: kind === "free" ? "" : value,
      };
    }
  );
}

/** The cover, as its `imeta` tag describes the address the `image` tag names. */
function readCover(event: NostrEvent): ImageMeta | undefined {
  const url = getTagValue(event, "image");
  if (!url) {
    return undefined;
  }
  return event.tags.map(parseImeta).find((image) => image?.url === url);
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
  const items = readItems(event);
  const cover = readCover(event);
  return {
    ...items,
    author: event.pubkey,
    capacity: count(getTagValue(event, "capacity")),
    contact: getTagValue(event, "contact") ?? "",
    cover,
    coverAlt: cover ? readText(event, "image-alt") : {},
    currency:
      oneOf(TICKET_CURRENCIES, getTagValue(event, "currency")) ?? "SATS",
    description,
    end: localTime(getTagValue(event, "end")) ?? "",
    event,
    id,
    included: readText(event, "included"),
    questions: readQuestions(
      event,
      new Set([...items.tickets, ...items.addons].map((item) => item.id))
    ),
    refundPolicy: readText(event, "refund-policy"),
    start: localTime(getTagValue(event, "start")) ?? "",
    timezone: getTagValue(event, "tzid") || "UTC",
    title,
    updatedAt: event.created_at,
    vat: readRate(getTagValue(event, "vat")),
    venue: getTagValue(event, "location") ?? "",
    vouchers: readVouchers(
      event,
      new Set(items.tickets.map((ticket) => ticket.id))
    ),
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

/** Every text of the event buyers read: its own, then each item's, question's and answer's. */
function everyText(fields: EventFields): Texts[] {
  return [
    fields.title,
    fields.description,
    fields.included,
    fields.refundPolicy,
    ...(fields.cover ? [fields.coverAlt] : []),
    ...fields.tickets.flatMap((ticket) => [ticket.name, ticket.description]),
    ...fields.addons.flatMap((addon) => [addon.name, addon.description]),
    ...fields.questions.flatMap((question) => [
      question.label,
      ...(question.type === "choice"
        ? question.options.map((option) => option.label)
        : []),
    ]),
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
  item: Pick<Ticket, "name" | "price" | "saleStart" | "saleEnd" | "vat">,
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
  if (item.vat !== undefined && !isRate(item.vat)) {
    return `Check the VAT rate of “${name}”.`;
  }
  return undefined;
}

/** What's wrong with a ticket's own settings: its limits per order, and who can buy it. */
function ticketProblem(
  fields: EventFields,
  ticket: Ticket,
  main: string
): string | undefined {
  const name = textIn(ticket.name, main);
  const { minPerOrder: min, maxPerOrder: max } = ticket;
  if (min !== undefined && max !== undefined && min > max) {
    return `“${name}” needs more per order than it allows.`;
  }
  if (
    min !== undefined &&
    ticket.capacity !== undefined &&
    min > ticket.capacity
  ) {
    return `“${name}” needs more per order than there are.`;
  }
  if (!ticket.voucherOnly) {
    return undefined;
  }
  const vouchers = vouchersFor(fields, ticket.id);
  if (vouchers.length === 0) {
    return `“${name}” is sold only with a voucher, but no voucher is for it.`;
  }
  if (min !== undefined && vouchers.every((voucher) => voucher.uses < min)) {
    return `“${name}” needs ${min} per order, more than a code for it buys.`;
  }
  return undefined;
}

function questionProblem(
  question: Question,
  main: string,
  language: string
): string | undefined {
  const label = textIn(question.label, main);
  if (!label) {
    return `Write every question in ${language}.`;
  }
  if (question.items.length === 0) {
    return `Pick the tickets or add-ons “${label}” is asked for.`;
  }
  if (question.type !== "choice") {
    return undefined;
  }
  if (question.options.length < 2) {
    return `Give “${label}” at least two answers.`;
  }
  if (question.options.some((option) => !textIn(option.label, main))) {
    return `Write every answer to “${label}” in ${language}.`;
  }
  return undefined;
}

/** What's wrong with a voucher's discount, if anything. */
function discountProblem(
  fields: EventFields,
  voucher: Voucher
): string | undefined {
  const name = voucher.name.trim();
  if (voucher.discount === "percent") {
    const share = Number(voucher.value);
    return isRate(voucher.value) && share > 0
      ? undefined
      : `Check the discount of “${name}”.`;
  }
  if (voucher.discount === "amount") {
    return isPrice(fields.currency, voucher.value) && Number(voucher.value) > 0
      ? undefined
      : `Check the discount of “${name}”.`;
  }
  return undefined;
}

function voucherProblem(
  fields: EventFields,
  voucher: Voucher,
  seen: Set<string>
): string | undefined {
  const name = voucher.name.trim();
  if (!name) {
    return "Name every voucher.";
  }
  if (voucher.tickets.length === 0) {
    return `Pick the tickets “${name}” is for.`;
  }
  if (voucher.codes.length === 0) {
    return `Add codes to “${name}”.`;
  }
  for (const code of voucher.codes) {
    if (seen.has(code)) {
      return `The code ${code} is given more than once.`;
    }
    seen.add(code);
  }
  return discountProblem(fields, voucher);
}

/** What the event needs about itself: a name, dates, a ticket, and readable settings. */
function eventProblem(fields: EventFields, main: string): string | undefined {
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
  if (fields.vat !== undefined && !isRate(fields.vat)) {
    return "Check the event’s VAT rate.";
  }
  if (fields.contact.trim() && !isEmail(fields.contact.trim())) {
    return "Check the contact email.";
  }
  return undefined;
}

/**
 * What the event needs before it can go on sale: a name in the main
 * language, when it starts and ends, and at least one ticket, each ticket
 * and add-on with a name and a price; every question written and asked for
 * something, and every voucher named, for a ticket, with codes of its own.
 */
export function publishProblem(
  fields: EventFields,
  locales: readonly string[],
  language = "the main language"
): string | undefined {
  const [main = ""] = locales;
  const problems = [
    () => eventProblem(fields, main),
    ...fields.tickets.map(
      (ticket) => () =>
        itemProblem(fields, ticket, "ticket", main) ??
        ticketProblem(fields, ticket, main)
    ),
    ...fields.addons.map(
      (addon) => () => itemProblem(fields, addon, "add-on", main)
    ),
    ...fields.questions.map(
      (question) => () => questionProblem(question, main, language)
    ),
  ];
  for (const problem of problems) {
    const found = problem();
    if (found) {
      return found;
    }
  }
  const seen = new Set<string>();
  for (const voucher of fields.vouchers) {
    const found = voucherProblem(fields, voucher, seen);
    if (found) {
      return found;
    }
  }
  return seen.size > MAX_CODES
    ? `Give out up to ${MAX_CODES} codes in all, across every voucher.`
    : undefined;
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
