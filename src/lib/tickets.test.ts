import type { NostrEvent } from "applesauce-core/helpers/event";
import { describe, expect, it } from "vitest";

import type { Template } from "@/lib/model";
import { TICKETED_EVENT_DRAFT_KIND, TICKETED_EVENT_KIND } from "@/lib/model";
import type { Project } from "@/lib/project";
import type { EventFields, Ticket } from "@/lib/tickets";
import {
  blankEvent,
  eventStatus,
  eventTemplate,
  eventTombstoneTemplate,
  inCurrency,
  inOrder,
  isCode,
  MAX_CODES,
  missingTexts,
  newAddon,
  newCodes,
  newTicket,
  newVoucher,
  parseEventVersion,
  parsePrice,
  parseRate,
  pricedIn,
  publishProblem,
  resolveTickets,
  sameEvent,
  withAddon,
  withoutAddon,
  withoutTicket,
  withQuestion,
  withVoucher,
  withText,
  withTicket,
} from "@/lib/tickets";

const ALICE = "a".repeat(64);
const BOB = "b".repeat(64);
const STRANGER = "d".repeat(64);
const EVENT = "0123456789abcdef";
const OTHER = "fedcba9876543210";
const GENERAL = "1111111111111111";
const VIP = "2222222222222222";
const DINNER = "3333333333333333";
const WORKSHOP = "4444444444444444";
const LOCALES = ["en", "pt"];

const project = {
  address: `30304:${ALICE}:p1`,
  members: [ALICE, BOB],
  viewers: [],
} as unknown as Project;

let clock = 1000;

function signed(template: Template, pubkey: string): NostrEvent {
  clock += 1;
  return {
    ...template,
    created_at: clock,
    id: `${pubkey.slice(0, 4)}${clock}`,
    pubkey,
    sig: "sig",
  };
}

const conference: EventFields = {
  addons: [
    {
      capacity: 80,
      description: { en: "Three courses" },
      id: DINNER,
      name: { en: "Dinner seat", pt: "Lugar no jantar" },
      perTicket: 2,
      price: "50000",
    },
    {
      description: {},
      id: WORKSHOP,
      name: { en: "Workshop" },
      perTicket: 1,
      price: "0",
    },
  ],
  capacity: 500,
  contact: "",
  coverAlt: {},
  currency: "SATS",
  description: { en: "Bitcoin on the island.", pt: "Bitcoin na ilha." },
  end: "2027-03-03T18:00",
  id: EVENT,
  included: {},
  questions: [],
  refundPolicy: {},
  start: "2027-03-01T09:00",
  tickets: [
    {
      addons: [DINNER, WORKSHOP],
      capacity: 400,
      description: { en: "All three days" },
      id: GENERAL,
      name: { en: "General admission", pt: "Entrada geral" },
      paused: false,
      price: "210000",
      saleEnd: "2027-02-28T23:59",
      voucherOnly: false,
    },
    {
      addons: [DINNER],
      description: {},
      id: VIP,
      name: { en: "VIP", pt: "VIP" },
      paused: false,
      price: "1000000",
      voucherOnly: false,
    },
  ],
  timezone: "Atlantic/Madeira",
  title: { en: "Bitcoin Atlantis", pt: "Bitcoin Atlantis" },
  venue: "Funchal",
  vouchers: [],
};

const SPEAKER = "5555555555555555";
const DIET = "6666666666666666";
const VEGAN = "7777777777777777";
const MEAT = "8888888888888888";
const SPEAKERS = "9999999999999999";

/** The conference with everything else an event can have set. */
const full: EventFields = {
  ...conference,
  contact: "hello@example.org",
  cover: {
    alt: "",
    hash: "a".repeat(64),
    height: 1080,
    sizes: [
      { url: `https://media.example.org/${"b".repeat(64)}.webp`, width: 640 },
      { url: `https://media.example.org/${"a".repeat(64)}.webp`, width: 1920 },
    ],
    url: `https://media.example.org/${"a".repeat(64)}.webp`,
    width: 1920,
  },
  coverAlt: { en: "The bay at dusk" },
  included: { en: "Talks and lunch", pt: "Palestras e almoço" },
  questions: [
    {
      id: DIET,
      items: [GENERAL, DINNER],
      label: { en: "What do you eat?", pt: "O que come?" },
      options: [
        { id: VEGAN, label: { en: "Vegan", pt: "Vegano" } },
        { id: MEAT, label: { en: "Anything", pt: "Tudo" } },
      ],
      required: true,
      type: "choice",
    },
  ],
  refundPolicy: { en: "Until a month before." },
  tickets: [
    ...conference.tickets,
    {
      addons: [],
      description: {},
      id: SPEAKER,
      maxPerOrder: 1,
      minPerOrder: 1,
      name: { en: "Speaker pass" },
      paused: true,
      price: "0",
      vat: "5",
      voucherOnly: true,
    },
  ],
  vat: "22",
  vouchers: [
    {
      codes: ["ABCD-EFGH", "JKLM-NPQR"],
      discount: "percent",
      id: SPEAKERS,
      name: "Speakers",
      tickets: [GENERAL, SPEAKER],
      uses: 2,
      validUntil: "2027-02-01T00:00",
      value: "50",
    },
  ],
};

describe("event versions", () => {
  it("writes the event, its tickets, add-ons and offers as tags", () => {
    const { tags, kind, content } = eventTemplate(
      project,
      conference,
      TICKETED_EVENT_KIND
    );
    expect(kind).toBe(TICKETED_EVENT_KIND);
    expect(content).toBe("");
    expect(tags).toEqual([
      ["d", EVENT],
      ["a", project.address],
      ["start", "2027-03-01T09:00"],
      ["end", "2027-03-03T18:00"],
      ["tzid", "Atlantic/Madeira"],
      ["location", "Funchal"],
      ["currency", "SATS"],
      ["capacity", "500"],
      ["text", "en", "Bitcoin Atlantis", "Bitcoin on the island."],
      ["text", "pt", "Bitcoin Atlantis", "Bitcoin na ilha."],
      ["ticket", GENERAL, "210000", "400", "", "2027-02-28T23:59", "", "", ""],
      ["ticket-text", GENERAL, "en", "General admission", "All three days"],
      ["ticket-text", GENERAL, "pt", "Entrada geral", ""],
      ["ticket", VIP, "1000000", "", "", "", "", "", ""],
      ["ticket-text", VIP, "en", "VIP", ""],
      ["ticket-text", VIP, "pt", "VIP", ""],
      ["addon", DINNER, "50000", "80", "2", ""],
      ["addon-text", DINNER, "en", "Dinner seat", "Three courses"],
      ["addon-text", DINNER, "pt", "Lugar no jantar", ""],
      ["addon", WORKSHOP, "0", "", "1", ""],
      ["addon-text", WORKSHOP, "en", "Workshop", ""],
      ["offer", GENERAL, DINNER],
      ["offer", GENERAL, WORKSHOP],
      ["offer", VIP, DINNER],
      ["alt", "Tickets for Bitcoin Atlantis"],
    ]);
  });

  it("reads back what it wrote", () => {
    const event = signed(
      eventTemplate(project, conference, TICKETED_EVENT_DRAFT_KIND),
      ALICE
    );
    const {
      author,
      event: source,
      updatedAt,
      ...fields
    } = parseEventVersion(event) ?? {};
    expect(author).toBe(ALICE);
    expect(source).toBe(event);
    expect(updatedAt).toBe(event.created_at);
    expect(fields).toEqual(conference);
  });

  it("reads back everything else an event can have", () => {
    const event = signed(
      eventTemplate(project, full, TICKETED_EVENT_DRAFT_KIND),
      ALICE
    );
    const version = parseEventVersion(event);
    expect(version).toEqual({
      ...full,
      author: ALICE,
      event,
      updatedAt: event.created_at,
    });
    expect(event.tags).toContainEqual(["voucher-only", SPEAKER]);
    expect(event.tags).toContainEqual(["code", SPEAKERS, "ABCD-EFGH"]);
    expect(event.tags).toContainEqual(["ask", DIET, DINNER]);
    expect(event.tags).toContainEqual(["image-alt", "en", "The bay at dusk"]);
  });

  it("leaves out offers of add-ons the event doesn't have", () => {
    const fields = withTicket(conference, {
      ...conference.tickets[1],
      addons: [DINNER, OTHER],
    } as EventFields["tickets"][number]);
    const { tags } = eventTemplate(project, fields, TICKETED_EVENT_KIND);
    expect(tags.filter(([name]) => name === "offer")).toEqual([
      ["offer", GENERAL, DINNER],
      ["offer", GENERAL, WORKSHOP],
      ["offer", VIP, DINNER],
    ]);
  });

  it("ignores a version without a proper id, and items without one", () => {
    const bad = signed(
      { content: "", kind: TICKETED_EVENT_KIND, tags: [["d", "nope"]] },
      ALICE
    );
    expect(parseEventVersion(bad)).toBeUndefined();
    const odd = signed(
      {
        content: "",
        kind: TICKETED_EVENT_KIND,
        tags: [
          ["d", EVENT],
          ["ticket", "short", "10"],
          ["ticket", GENERAL, "10"],
          ["ticket", GENERAL, "20"],
          ["addon", DINNER, "5", "-3", "500"],
        ],
      },
      ALICE
    );
    const parsed = parseEventVersion(odd);
    expect(parsed?.tickets.map((ticket) => ticket.price)).toEqual(["10"]);
    expect(parsed?.addons[0]?.capacity).toBeUndefined();
    expect(parsed?.addons[0]?.perTicket).toBe(99);
    expect(parsed?.currency).toBe("SATS");
    expect(parsed?.timezone).toBe("UTC");
  });

  it("takes the event off sale with a tombstone naming it", () => {
    expect(eventTombstoneTemplate(project, EVENT, TICKETED_EVENT_KIND)).toEqual(
      {
        content: "",
        kind: TICKETED_EVENT_KIND,
        tags: [["d", EVENT], ["a", project.address], ["deleted"]],
      }
    );
  });
});

describe("prices", () => {
  it("reads whole sats, with or without group marks", () => {
    expect(parsePrice("SATS", "210000")).toBe("210000");
    expect(parsePrice("SATS", "210,000")).toBe("210000");
    expect(parsePrice("SATS", "210.000")).toBe("210000");
    expect(parsePrice("SATS", " 210 000 sats ")).toBe("210000");
    expect(parsePrice("SATS", "0")).toBe("0");
    expect(parsePrice("SATS", "007")).toBe("7");
  });

  it("refuses parts of a sat and what isn't a number", () => {
    expect(parsePrice("SATS", "1.5")).toBeUndefined();
    expect(parsePrice("SATS", "21,50")).toBeUndefined();
    expect(parsePrice("SATS", "-100")).toBeUndefined();
    expect(parsePrice("SATS", "free")).toBeUndefined();
    expect(parsePrice("SATS", "")).toBeUndefined();
  });

  it("reads euros and dollars with cents after a point or a comma", () => {
    expect(parsePrice("EUR", "49")).toBe("49");
    expect(parsePrice("EUR", "49,5")).toBe("49.50");
    expect(parsePrice("EUR", "€49.50")).toBe("49.50");
    expect(parsePrice("EUR", "49.00")).toBe("49");
    expect(parsePrice("EUR", "1.234,56")).toBe("1234.56");
    expect(parsePrice("USD", "$1,234.56")).toBe("1234.56");
    expect(parsePrice("USD", "1,500")).toBe("1500");
    expect(parsePrice("USD", "1.999")).toBe("1999");
    expect(parsePrice("EUR", "4.995")).toBe("4995");
    expect(parsePrice("EUR", "1.2.3")).toBeUndefined();
  });

  it("refuses a zero before a group mark, and another currency's signs", () => {
    expect(parsePrice("EUR", "0.500")).toBeUndefined();
    expect(parsePrice("EUR", "0.50")).toBe("0.50");
    expect(parsePrice("EUR", "100 sats")).toBeUndefined();
    expect(parsePrice("USD", "€49")).toBeUndefined();
    expect(parsePrice("SATS", "€5")).toBeUndefined();
    expect(parsePrice("SATS", "$5")).toBeUndefined();
    expect(parsePrice("USD", "49 USD")).toBe("49");
  });
});

describe("tickets and add-ons", () => {
  it("adds a ticket offered with every add-on, and replaces it by id", () => {
    const ticket = newTicket(conference);
    expect(ticket.addons).toEqual([DINNER, WORKSHOP]);
    const added = withTicket(conference, ticket);
    expect(added.tickets.at(-1)).toBe(ticket);
    const renamed = withTicket(added, { ...ticket, name: { en: "Student" } });
    expect(renamed.tickets).toHaveLength(3);
    expect(renamed.tickets.at(-1)?.name).toEqual({ en: "Student" });
    expect(withoutTicket(renamed, ticket.id).tickets).toHaveLength(2);
  });

  it("offers an add-on with exactly the tickets picked", () => {
    const addon = newAddon();
    expect(addon.perTicket).toBe(1);
    const offered = withAddon(conference, addon, [VIP]);
    expect(offered.tickets.map((ticket) => ticket.addons)).toEqual([
      [DINNER, WORKSHOP],
      [DINNER, addon.id],
    ]);
    const moved = withAddon(
      offered,
      conference.addons[0] as EventFields["addons"][number],
      [VIP]
    );
    expect(moved.tickets.map((ticket) => ticket.addons)).toEqual([
      [WORKSHOP],
      [DINNER, addon.id],
    ]);
  });

  it("changes nothing when an add-on is saved again or picked in another order", () => {
    const [dinner] = conference.addons;
    const saved = withAddon(
      conference,
      dinner as EventFields["addons"][number],
      [GENERAL, VIP]
    );
    expect(sameEvent(saved, conference)).toBe(true);
    const [general] = conference.tickets;
    const repicked = withTicket(conference, {
      ...(general as EventFields["tickets"][number]),
      addons: [WORKSHOP, DINNER],
    });
    expect(sameEvent(repicked, conference)).toBe(true);
  });

  it("takes a removed add-on off every ticket", () => {
    const fields = withoutAddon(conference, DINNER);
    expect(fields.addons.map((addon) => addon.id)).toEqual([WORKSHOP]);
    expect(fields.tickets.map((ticket) => ticket.addons)).toEqual([
      [WORKSHOP],
      [],
    ]);
  });

  it("keeps only languages written", () => {
    expect(withText({ en: "A" }, "pt", "B")).toEqual({ en: "A", pt: "B" });
    expect(withText({ en: "A", pt: "B" }, "pt", "  ")).toEqual({ en: "A" });
  });
});

describe("publishing", () => {
  it("needs a name, dates and named, priced tickets", () => {
    const blank = blankEvent(EVENT, "Atlantic/Madeira");
    expect(publishProblem(blank, LOCALES)).toBe("Give the event a name first.");
    const named = { ...blank, title: { en: "Bitcoin Atlantis" } };
    expect(publishProblem(named, LOCALES)).toBe(
      "Set when the event starts and ends."
    );
    const backwards = {
      ...named,
      end: "2027-03-01T09:00",
      start: "2027-03-03T18:00",
    };
    expect(publishProblem(backwards, LOCALES)).toBe(
      "The event has to end after it starts."
    );
    const dated = { ...named, end: conference.end, start: conference.start };
    expect(publishProblem(dated, LOCALES)).toBe("Add a ticket first.");
    const unnamed = withTicket(dated, { ...newTicket(dated), price: "1" });
    expect(publishProblem(unnamed, LOCALES)).toBe("Give every ticket a name.");
    expect(publishProblem(conference, LOCALES)).toBeUndefined();
  });

  it("checks prices against the currency", () => {
    const euros = { ...conference, currency: "EUR" as const };
    expect(publishProblem(euros, LOCALES)).toBeUndefined();
    const fraction = withTicket(conference, {
      ...conference.tickets[0],
      price: "49.50",
    } as EventFields["tickets"][number]);
    expect(publishProblem(fraction, LOCALES)).toBe(
      "Give “General admission” a price in whole sats."
    );
    const addon = withAddon(
      conference,
      { ...conference.addons[1], price: "" } as EventFields["addons"][number],
      [GENERAL]
    );
    expect(publishProblem(addon, LOCALES)).toBe("Give “Workshop” a price.");
  });

  it("needs a sale to end after it starts", () => {
    const fields = withTicket(conference, {
      ...conference.tickets[1],
      saleEnd: "2027-01-01T00:00",
      saleStart: "2027-02-01T00:00",
    } as EventFields["tickets"][number]);
    expect(publishProblem(fields, LOCALES)).toBe(
      "“VIP” has to come off sale after it goes on sale."
    );
  });

  it("counts the texts another language lacks", () => {
    expect(missingTexts(conference, LOCALES)).toEqual(new Map([["pt", 3]]));
    expect(missingTexts(conference, ["en"])).toEqual(new Map());
  });
});

describe("order, vouchers and questions", () => {
  it("puts items in the order dragged, keeping any not named after them", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(inOrder(items, ["c", "a", "b"]).map((item) => item.id)).toEqual([
      "c",
      "a",
      "b",
    ]);
    expect(inOrder(items, ["b"]).map((item) => item.id)).toEqual([
      "b",
      "a",
      "c",
    ]);
  });

  it("takes a removed ticket off every question and voucher", () => {
    const fields = withoutTicket(full, GENERAL);
    expect(fields.questions[0]?.items).toEqual([DINNER]);
    expect(fields.vouchers[0]?.tickets).toEqual([SPEAKER]);
    expect(withoutAddon(full, DINNER).questions[0]?.items).toEqual([GENERAL]);
  });

  it("reads VAT rates as percentages", () => {
    expect(parseRate("22")).toBe("22");
    expect(parseRate("22 %")).toBe("22");
    expect(parseRate("5,50")).toBe("5.5");
    expect(parseRate("0")).toBe("0");
    expect(parseRate("100")).toBe("100");
    expect(parseRate("100.5")).toBeUndefined();
    expect(parseRate("-5")).toBeUndefined();
    expect(parseRate("five")).toBeUndefined();
  });

  it("makes codes apart from those taken, and knows a code when it sees one", () => {
    const codes = newCodes(50, new Set(["ABCD-EFGH"]));
    expect(new Set(codes).size).toBe(50);
    expect(codes.every(isCode)).toBe(true);
    expect(codes).not.toContain("ABCD-EFGH");
    expect(isCode("SPEAKER2027")).toBe(true);
    expect(isCode("ab")).toBe(false);
    expect(isCode("-ABC")).toBe(false);
  });

  it("counts the questions' texts another language lacks", () => {
    const fields = withQuestion(full, {
      ...(full.questions[0] as EventFields["questions"][number]),
      label: { en: "What do you eat?" },
    });
    // The conference's three, the speaker pass, the question, the cover's alt text and the refund policy.
    expect(missingTexts(fields, LOCALES)).toEqual(new Map([["pt", 7]]));
  });
});

describe("publishing what else an event can have", () => {
  it("passes an event with everything set", () => {
    expect(publishProblem(full, LOCALES)).toBeUndefined();
  });

  it("needs a voucher for a ticket sold only with one", () => {
    const fields = { ...full, vouchers: [] };
    expect(publishProblem(fields, LOCALES)).toBe(
      "“Speaker pass” is sold only with a voucher, but no voucher is for it."
    );
  });

  it("needs a ticket's limits per order the right way round", () => {
    const fields = withTicket(full, {
      ...(full.tickets[2] as EventFields["tickets"][number]),
      maxPerOrder: 1,
      minPerOrder: 2,
    });
    expect(publishProblem(fields, LOCALES)).toBe(
      "“Speaker pass” needs more per order than it allows."
    );
  });

  it("needs questions written, asked for something, with answers", () => {
    const [diet] = full.questions;
    const question = diet as EventFields["questions"][number];
    const nowhere = withQuestion(full, { ...question, items: [] });
    expect(publishProblem(nowhere, LOCALES, "English")).toBe(
      "Pick the tickets or add-ons “What do you eat?” is asked for."
    );
    const lonely = withQuestion(full, {
      ...question,
      options: question.options.slice(0, 1),
    });
    expect(publishProblem(lonely, LOCALES, "English")).toBe(
      "Give “What do you eat?” at least two answers."
    );
    const unwritten = withQuestion(full, { ...question, label: {} });
    expect(publishProblem(unwritten, LOCALES, "English")).toBe(
      "Write every question in English."
    );
  });

  it("needs vouchers named, for a ticket, with codes of their own", () => {
    const [speakers] = full.vouchers;
    const voucher = speakers as EventFields["vouchers"][number];
    expect(
      publishProblem(withVoucher(full, { ...voucher, codes: [] }), LOCALES)
    ).toBe("Add codes to “Speakers”.");
    const twice = withVoucher(full, {
      ...newVoucher([GENERAL]),
      codes: ["ABCD-EFGH"],
      name: "Press",
    });
    expect(publishProblem(twice, LOCALES)).toBe(
      "The code ABCD-EFGH is given more than once."
    );
    expect(
      publishProblem(withVoucher(full, { ...voucher, value: "0" }), LOCALES)
    ).toBe("Check the discount of “Speakers”.");
  });

  it("checks the contact email and VAT rates", () => {
    expect(publishProblem({ ...full, contact: "hello" }, LOCALES)).toBe(
      "Check the contact email."
    );
    expect(publishProblem({ ...full, vat: "120" }, LOCALES)).toBe(
      "Check the event’s VAT rate."
    );
  });

  it("needs tickets there are enough of, and codes that buy enough", () => {
    const [general, , speaker] = full.tickets as Ticket[];
    expect(
      publishProblem(
        withTicket(full, { ...general, capacity: 2, minPerOrder: 3 } as Ticket),
        LOCALES
      )
    ).toBe("“General admission” needs more per order than there are.");
    expect(
      publishProblem(
        withTicket(full, {
          ...speaker,
          maxPerOrder: 3,
          minPerOrder: 3,
        } as Ticket),
        LOCALES
      )
    ).toBe("“Speaker pass” needs 3 per order, more than a code for it buys.");
  });

  it("gives out a limited number of codes in all", () => {
    const many = newCodes(MAX_CODES, new Set());
    const press = {
      ...newVoucher([GENERAL], "Press"),
      codes: many,
    };
    expect(publishProblem(withVoucher(full, press), LOCALES)).toBe(
      `Give out up to ${MAX_CODES} codes in all, across every voucher.`
    );
    const fewer = { ...press, codes: many.slice(2) };
    expect(publishProblem(withVoucher(full, fewer), LOCALES)).toBeUndefined();
  });
});

describe("changing the currency", () => {
  it("clears prices and amounts off, and keeps what's free or a percentage", () => {
    const amount = {
      ...newVoucher([GENERAL], "Friends"),
      codes: ["FRIENDS-2027"],
      discount: "amount" as const,
      value: "21000",
    };
    const priced = withVoucher(full, amount);
    expect(pricedIn(priced)).toBe(true);
    const euros = inCurrency(priced, "EUR");
    expect(euros.currency).toBe("EUR");
    expect(euros.tickets.map((ticket) => ticket.price)).toEqual(["", "", "0"]);
    expect(euros.vouchers.map((voucher) => voucher.value)).toEqual(["50", ""]);
    expect(publishProblem(euros, LOCALES)).toBe(
      "Give “General admission” a price."
    );
    const free = {
      ...priced,
      addons: [],
      tickets: priced.tickets.map((ticket) => ({ ...ticket, price: "0" })),
    };
    expect(pricedIn(free)).toBe(true);
    expect(pricedIn({ ...free, vouchers: [] })).toBe(false);
  });
});

describe("resolving", () => {
  it("pairs each event's newest draft and version on sale", () => {
    const draft = signed(
      eventTemplate(project, conference, TICKETED_EVENT_DRAFT_KIND),
      ALICE
    );
    const onSale = signed(
      eventTemplate(project, conference, TICKETED_EVENT_KIND),
      ALICE
    );
    const { events } = resolveTickets(project, [draft, onSale]);
    expect(events).toHaveLength(1);
    expect(events[0] && eventStatus(events[0])).toBe("published");

    const edited = signed(
      eventTemplate(
        project,
        { ...conference, venue: "Machico" },
        TICKETED_EVENT_DRAFT_KIND
      ),
      BOB
    );
    const changed = resolveTickets(project, [draft, onSale, edited]);
    expect(changed.byId.get(EVENT)?.draft?.venue).toBe("Machico");
    const [event] = changed.events;
    expect(event && eventStatus(event)).toBe("changed");
  });

  it("ignores strangers and other projects", () => {
    const stranger = signed(
      eventTemplate(project, conference, TICKETED_EVENT_DRAFT_KIND),
      STRANGER
    );
    const elsewhere = signed(
      eventTemplate(
        { address: `30304:${ALICE}:p2` },
        conference,
        TICKETED_EVENT_DRAFT_KIND
      ),
      ALICE
    );
    expect(resolveTickets(project, [stranger, elsewhere]).events).toEqual([]);
  });

  it("keeps the draft of an unpublished event, and drops a deleted one", () => {
    const draft = signed(
      eventTemplate(project, conference, TICKETED_EVENT_DRAFT_KIND),
      ALICE
    );
    const onSale = signed(
      eventTemplate(project, conference, TICKETED_EVENT_KIND),
      ALICE
    );
    const off = signed(
      eventTombstoneTemplate(project, EVENT, TICKETED_EVENT_KIND),
      BOB
    );
    const unpublished = resolveTickets(project, [draft, onSale, off]);
    const [event] = unpublished.events;
    expect(event?.published).toBeUndefined();
    expect(event?.publishedEvent).toBe(off);
    expect(event && eventStatus(event)).toBe("draft");

    const gone = signed(
      eventTombstoneTemplate(project, EVENT, TICKETED_EVENT_DRAFT_KIND),
      BOB
    );
    expect(resolveTickets(project, [draft, onSale, off, gone]).events).toEqual(
      []
    );
  });

  it("lists events being set up first, then the latest to start", () => {
    const later = signed(
      eventTemplate(project, conference, TICKETED_EVENT_DRAFT_KIND),
      ALICE
    );
    const earlier = signed(
      eventTemplate(
        project,
        { ...conference, id: OTHER, start: "2026-03-01T09:00" },
        TICKETED_EVENT_DRAFT_KIND
      ),
      ALICE
    );
    const fresh = signed(
      eventTemplate(
        project,
        blankEvent(GENERAL, "UTC"),
        TICKETED_EVENT_DRAFT_KIND
      ),
      ALICE
    );
    const { events } = resolveTickets(project, [earlier, later, fresh]);
    expect(events.map((event) => event.id)).toEqual([GENERAL, EVENT, OTHER]);
  });
});
