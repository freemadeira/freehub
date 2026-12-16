import { cn } from "cn";
import { format, fromUnixTime } from "date-fns";
import {
  EllipsisIcon,
  LinkIcon,
  PlusIcon,
  SquareArrowOutUpRightIcon,
  TicketIcon,
  Trash2Icon,
} from "lucide-react";
import type { KeyboardEvent } from "react";
import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

import { copyText } from "@/components/copy";
import { IconButton } from "@/components/icon-button";
import { Section } from "@/components/page-section";
import { ProjectAvatar } from "@/components/project-avatar";
import { ago } from "@/components/timeline";
import type { Crumb } from "@/components/top-bar";
import { TopBar } from "@/components/top-bar";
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
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { WebsiteConfig } from "@/config";
import { CoverField } from "@/features/tickets/cover-field";
import { AddonDialog, TicketDialog } from "@/features/tickets/item-dialogs";
import {
  EmptyList,
  ItemRow,
  SortableItems,
  translationNote,
  UNFINISHED,
} from "@/features/tickets/item-list";
import { QuestionsSection } from "@/features/tickets/questions";
import {
  CountInput,
  DateTimeInput,
  Field,
  Problem,
  RateInput,
  readCount,
  TranslatedText,
} from "@/features/tickets/ticket-fields";
import {
  CURRENCY_LABELS,
  eventName,
  eventPath,
  formatMoment,
  formatPrice,
  formatWhen,
  languageName,
  STATUS_DOTS,
  STATUS_LABELS,
  ticketsPath,
  zoneCity,
  zoneLabel,
} from "@/features/tickets/tickets-context";
import { VouchersSection } from "@/features/tickets/vouchers";
import { onLeave } from "@/lib/leaving";
import { canEdit } from "@/lib/model";
import type { Project } from "@/lib/project";
import {
  currentEvent,
  deleteEvent,
  publishEvent,
  unpublishEvent,
  updateEvent,
} from "@/lib/ticket-actions";
import type {
  Addon,
  EventFields,
  Texts,
  Ticket,
  TicketCurrency,
  TicketedEvent,
} from "@/lib/tickets";
import {
  addonsOf,
  blankEvent,
  currentVersion,
  eventStatus,
  firstText,
  inOrder,
  isEmail,
  isPrice,
  missingTexts,
  newAddon,
  newTicket,
  parseRate,
  publishProblem,
  TICKET_CURRENCIES,
  ticketsOffering,
  withAddon,
  withoutAddon,
  withoutTicket,
  withText,
  withTicket,
} from "@/lib/tickets";

const TITLE = "text-3xl leading-tight font-bold tracking-tight sm:text-4xl";

/** Every time zone, by its place, to type the start of. */
const TIME_ZONES = Intl.supportedValuesOf("timeZone")
  .map((zone) => ({ label: zoneLabel(zone), value: zone }))
  .toSorted((a, b) => a.label.localeCompare(b.label));

/** The time zones to pick from, with the event's own even if this browser doesn't know it. */
function timeZones(current: string): { label: string; value: string }[] {
  return TIME_ZONES.some((zone) => zone.value === current)
    ? TIME_ZONES
    : [{ label: zoneLabel(current), value: current }, ...TIME_ZONES];
}

const NOTHING_NEW = "Nothing new to publish.";

interface EventViewProps {
  project: Project;
  website: WebsiteConfig;
  event: TicketedEvent;
  pubkey: string;
}

function crumbsFor(
  project: Project,
  website: WebsiteConfig,
  event: TicketedEvent
): Crumb[] {
  return [
    {
      href: `/p/${project.slug}`,
      icon: <ProjectAvatar project={project} />,
      label: project.title,
    },
    {
      href: ticketsPath(project),
      icon: <TicketIcon className="text-muted-foreground size-4 shrink-0" />,
      label: "Tickets",
    },
    { label: eventName(event, website) || "Untitled event" },
  ];
}

/** The event's ⋯ menu: its link in the app, and deleting it. */
function EventMenu({
  project,
  website,
  event,
  editable,
}: {
  project: Project;
  website: WebsiteConfig;
  event: TicketedEvent;
  editable: boolean;
}) {
  const [, navigate] = useLocation();
  const [confirming, setConfirming] = useState(false);
  const name = eventName(event, website);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <IconButton label="Event options">
              <EllipsisIcon />
            </IconButton>
          }
        />
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onClick={async () => {
              const path = eventPath(project, event, name);
              if (await copyText(`${globalThis.location.origin}${path}`)) {
                toast.success("Link copied");
              }
            }}
          >
            <LinkIcon />
            Copy link
          </DropdownMenuItem>
          {editable && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => setConfirming(true)}
                variant="destructive"
              >
                <Trash2Icon />
                Delete event
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog onOpenChange={setConfirming} open={confirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {name || "this event"}?</AlertDialogTitle>
            <AlertDialogDescription>
              {event.published
                ? `Its tickets come off ${website.name}, and it disappears for everyone in the project. Tickets already sold stay with the website.`
                : "It disappears for everyone in the project."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                navigate(ticketsPath(project), { replace: true });
                deleteEvent(project, event);
              }}
              variant="destructive"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Where the event stands: a dot and words, with when it was last published. */
function StatusLine({ event }: { event: TicketedEvent }) {
  const status = eventStatus(event);
  const { published } = event;
  return (
    <p className="text-muted-foreground flex min-w-0 items-center gap-2 text-sm">
      <span
        aria-hidden
        className={cn("size-2 shrink-0 rounded-full", STATUS_DOTS[status])}
      />
      <span className="truncate">
        {STATUS_LABELS[status]}
        {published && (
          <>
            {" · "}
            <time
              dateTime={fromUnixTime(published.updatedAt).toISOString()}
              title={format(fromUnixTime(published.updatedAt), "PPpp")}
            >
              published {ago(published.updatedAt).toLowerCase()}
            </time>
          </>
        )}
      </span>
    </p>
  );
}

/** Texts written in the main language that another language lacks, if any. */
function MissingNote({
  fields,
  website,
}: {
  fields: EventFields;
  website: WebsiteConfig;
}) {
  const [main = ""] = website.locales;
  const missing = [...missingTexts(fields, website.locales)];
  if (missing.length === 0) {
    return null;
  }
  return (
    <p className={cn("text-xs", UNFINISHED)}>
      {missing
        .map(
          ([locale, count]) =>
            `${count} ${count === 1 ? "text" : "texts"} not in ${languageName(locale)}`
        )
        .join(" · ")}
      : buyers see the {languageName(main)}
    </p>
  );
}

/** Above the page: where the event stands, and putting it on sale or taking it off. */
function PublishBar({
  project,
  website,
  event,
  fields,
  typing,
  editable,
  onPublish,
}: {
  project: Project;
  website: WebsiteConfig;
  event: TicketedEvent;
  fields: EventFields;
  /** Whether something's typed and not saved yet, which is new to publish. */
  typing: boolean;
  editable: boolean;
  onPublish: () => void;
}) {
  const problemId = useId();
  const [stopping, setStopping] = useState(false);
  const status = eventStatus(event);
  // What has to change first, said beside the button.
  const fix = publishProblem(
    fields,
    website.locales,
    languageName(website.locales[0] ?? "")
  );
  const problem =
    fix ?? (status === "published" && !typing ? NOTHING_NEW : undefined);
  const name = eventName(event, website);
  return (
    <div className="bg-background/85 sticky top-14 z-20 flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 backdrop-blur-md sm:px-6">
      <div className="flex min-w-0 flex-col">
        <StatusLine event={event} />
        {editable && fix && (
          <p className="text-muted-foreground text-xs sm:hidden">{fix}</p>
        )}
        <MissingNote fields={fields} website={website} />
      </div>
      <div className="ml-auto flex min-w-0 items-center gap-1">
        {event.published && (
          <a
            className={buttonVariants({ size: "sm", variant: "ghost" })}
            href={website.url}
            rel="noopener noreferrer"
            target="_blank"
          >
            <SquareArrowOutUpRightIcon />
            View site
          </a>
        )}
        {editable && (
          <>
            {fix && (
              <span
                className="text-muted-foreground truncate px-2 text-sm max-sm:hidden"
                id={problemId}
              >
                {fix}
              </span>
            )}
            {event.published && (
              <Button
                onClick={() => setStopping(true)}
                size="sm"
                variant="outline"
              >
                Unpublish
              </Button>
            )}
            {/* Not disabled: it still says why when pressed, and a press that
                saves what's typed on the way still publishes it. */}
            <Button
              aria-describedby={fix ? problemId : undefined}
              aria-disabled={problem !== undefined}
              className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
              onClick={() => {
                if (problem) {
                  toast(problem);
                } else {
                  onPublish();
                }
              }}
              size="sm"
            >
              {event.published ? "Update" : "Publish"}
            </Button>
          </>
        )}
      </div>
      <AlertDialog onOpenChange={setStopping} open={stopping}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Stop selling tickets for {name || "this event"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              It comes off {website.name} until you publish it again. Its draft
              stays here, and tickets already sold stay valid.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (await unpublishEvent(project, event)) {
                  toast.success(`Taken off ${website.name}`);
                }
              }}
              variant="destructive"
            >
              Unpublish
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** The fields typed into, kept here until focus leaves them. */
type Typed = Partial<
  Pick<
    EventFields,
    | "title"
    | "description"
    | "venue"
    | "capacity"
    | "contact"
    | "included"
    | "refundPolicy"
    | "coverAlt"
  >
>;

function DetailsSection({
  website,
  fields,
  editable,
  onType,
  onTyped,
  onChange,
}: {
  website: WebsiteConfig;
  fields: EventFields;
  editable: boolean;
  onType: (typed: Typed) => void;
  onTyped: () => void;
  onChange: (change: Partial<EventFields>) => void;
}) {
  const id = useId();
  const [, ...others] = website.locales;
  const backwards = Boolean(
    fields.start && fields.end && fields.end <= fields.start
  );
  return (
    <Section title="Details">
      <div className="flex flex-col gap-6">
        {others.length > 0 && (
          <Field
            id={`${id}-name`}
            label={`Name in ${others.map(languageName).join(" and ")}`}
          >
            <TranslatedText
              id={`${id}-name`}
              locales={website.locales}
              onBlur={onTyped}
              onChange={(title: Texts) => onType({ title })}
              readOnly={!editable}
              shown={others}
              value={fields.title}
            />
          </Field>
        )}
        <Field
          hint="Shown on the event’s page, above its tickets."
          id={`${id}-description`}
          label="Description"
        >
          <TranslatedText
            id={`${id}-description`}
            locales={website.locales}
            multiline
            onBlur={onTyped}
            onChange={(description: Texts) => onType({ description })}
            placeholder="What it’s about, and who it’s for."
            readOnly={!editable}
            value={fields.description}
          />
        </Field>
        <CoverField
          alt={fields.coverAlt}
          cover={fields.cover}
          editable={editable}
          onAlt={(coverAlt) => onType({ coverAlt })}
          onCover={(cover) => onChange({ cover })}
          onTyped={onTyped}
          website={website}
        />
        <div className="grid gap-x-4 gap-y-6 sm:grid-cols-2">
          <Field id={`${id}-venue`} label="Venue">
            <Input
              autoComplete="off"
              id={`${id}-venue`}
              onBlur={onTyped}
              onChange={(event) => onType({ venue: event.target.value })}
              placeholder="Where it happens"
              readOnly={!editable}
              value={fields.venue}
            />
          </Field>
          <Field
            hint="Start, end and sale times are in this time zone."
            id={`${id}-zone`}
            label="Time zone"
          >
            <Select
              disabled={!editable}
              items={timeZones(fields.timezone)}
              onValueChange={(timezone: string | null) => {
                if (timezone) {
                  onChange({ timezone });
                }
              }}
              value={fields.timezone}
            >
              <SelectTrigger className="w-full" id={`${id}-zone`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {timeZones(fields.timezone).map((zone) => (
                  <SelectItem key={zone.value} value={zone.value}>
                    {zone.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id={`${id}-start`} label="Starts">
            <DateTimeInput
              defaultTime="09:00"
              disabled={!editable}
              id={`${id}-start`}
              label="Starts"
              onChange={(start) => onChange({ start })}
              value={fields.start}
            />
          </Field>
          <Field
            hint={
              backwards && <Problem>It has to end after it starts.</Problem>
            }
            id={`${id}-end`}
            label="Ends"
          >
            <DateTimeInput
              defaultTime="18:00"
              disabled={!editable}
              earliest={fields.start}
              id={`${id}-end`}
              invalid={backwards}
              label="Ends"
              onChange={(end) => onChange({ end })}
              value={fields.end}
            />
          </Field>
        </div>
      </div>
    </Section>
  );
}

/** What buyers read before they buy, and where they write with questions. */
function BuyersSection({
  website,
  fields,
  editable,
  onType,
  onTyped,
}: {
  website: WebsiteConfig;
  fields: EventFields;
  editable: boolean;
  onType: (typed: Typed) => void;
  onTyped: () => void;
}) {
  const id = useId();
  const contact = fields.contact.trim();
  // Checked once focus leaves it, not on every key.
  const [left, setLeft] = useState(false);
  const wrong = left && contact !== "" && !isEmail(contact);
  return (
    <Section title="For buyers">
      <div className="flex flex-col gap-6">
        <Field
          hint="Shown before buying, like talks, lunch and the after-party."
          id={`${id}-included`}
          label="What’s included"
        >
          <TranslatedText
            id={`${id}-included`}
            locales={website.locales}
            multiline
            onBlur={onTyped}
            onChange={(included: Texts) => onType({ included })}
            placeholder="What a ticket gets you."
            readOnly={!editable}
            value={fields.included}
          />
        </Field>
        <Field id={`${id}-refunds`} label="Refund policy">
          <TranslatedText
            id={`${id}-refunds`}
            locales={website.locales}
            multiline
            onBlur={onTyped}
            onChange={(refundPolicy: Texts) => onType({ refundPolicy })}
            placeholder="Whether and until when buyers get their money back."
            readOnly={!editable}
            value={fields.refundPolicy}
          />
        </Field>
        <Field
          hint={
            wrong ? (
              <Problem>That doesn’t look like an email address.</Problem>
            ) : (
              "Where buyers write with questions about their tickets."
            )
          }
          id={`${id}-contact`}
          label="Contact email"
        >
          <Input
            aria-invalid={wrong}
            autoComplete="off"
            id={`${id}-contact`}
            onBlur={() => {
              setLeft(true);
              onTyped();
            }}
            onChange={(event) => onType({ contact: event.target.value })}
            placeholder="tickets@example.org"
            readOnly={!editable}
            type="email"
            value={fields.contact}
          />
        </Field>
      </div>
    </Section>
  );
}

/** How many of something one order can have, as short as reads clearly. */
function perOrder(ticket: Ticket): string | undefined {
  const { minPerOrder: min, maxPerOrder: max } = ticket;
  if (min !== undefined && max !== undefined) {
    return min === max ? `${min} per order` : `${min}–${max} per order`;
  }
  if (max !== undefined) {
    return `Up to ${max} per order`;
  }
  return min === undefined ? undefined : `At least ${min} per order`;
}

function ticketDetails(
  fields: EventFields,
  ticket: Ticket,
  locales: readonly string[]
): string[] {
  const details: string[] = [];
  if (ticket.paused) {
    details.push("Paused");
  }
  if (ticket.voucherOnly) {
    details.push("Only with a voucher");
  }
  if (ticket.capacity !== undefined) {
    details.push(
      `${ticket.capacity.toLocaleString()} ${ticket.capacity === 1 ? "ticket" : "tickets"}`
    );
  }
  const limits = perOrder(ticket);
  if (limits) {
    details.push(limits);
  }
  if (ticket.saleStart) {
    details.push(`From ${formatMoment(ticket.saleStart)}`);
  }
  if (ticket.saleEnd) {
    details.push(`Until ${formatMoment(ticket.saleEnd)}`);
  }
  if (ticket.vat) {
    details.push(`VAT ${ticket.vat}%`);
  }
  const addons = addonsOf(fields, ticket).map(
    (addon) => firstText(addon.name, locales) || "Untitled add-on"
  );
  details.push(addons.length > 0 ? `With ${addons.join(", ")}` : "No add-ons");
  return details;
}

/** Which tickets an add-on comes with, as short as reads clearly. */
function offerSummary(
  fields: EventFields,
  addon: Addon,
  locales: readonly string[]
): string {
  const tickets = ticketsOffering(fields, addon.id);
  if (tickets.length === 0) {
    return "Not offered with any ticket";
  }
  if (tickets.length > 1 && tickets.length === fields.tickets.length) {
    return "With every ticket";
  }
  const names = tickets.map(
    (ticket) => firstText(ticket.name, locales) || "Untitled ticket"
  );
  return `With ${names.join(", ")}`;
}

function addonDetails(
  fields: EventFields,
  addon: Addon,
  locales: readonly string[]
): string[] {
  const details = [`Up to ${addon.perTicket} per ticket`];
  if (addon.capacity !== undefined) {
    details.push(`${addon.capacity.toLocaleString()} in all`);
  }
  if (addon.vat) {
    details.push(`VAT ${addon.vat}%`);
  }
  details.push(offerSummary(fields, addon, locales));
  return details;
}

/** What a dialog is open for: a ticket or an add-on, new or one there is. */
type Editing =
  | { type: "ticket"; item: Ticket; isNew: boolean }
  | { type: "addon"; item: Addon; isNew: boolean };

/** Whether a price is set and not free: what changing the currency changes. */
function charged(item: Ticket | Addon): boolean {
  return item.price !== "" && item.price !== "0";
}

/** The item with its price cleared, unless it's free. */
function cleared<T extends Ticket | Addon>(item: T): T {
  return charged(item) ? { ...item, price: "" } : item;
}

/** The event in another currency, its prices cleared to set again, free ones kept. */
function inCurrency(
  fields: EventFields,
  currency: TicketCurrency
): EventFields {
  return {
    ...fields,
    addons: fields.addons.map(cleared),
    currency,
    tickets: fields.tickets.map(cleared),
  };
}

/** Asks before the currency changes under prices set in the old one. */
function CurrencyDialog({
  website,
  fields,
  next,
  onClose,
  onChange,
  onSave,
}: {
  website: WebsiteConfig;
  fields: EventFields;
  /** The currency picked, while asking. */
  next?: TicketCurrency;
  onClose: () => void;
  onChange: (change: Partial<EventFields>) => void;
  onSave: (change: (fields: EventFields) => EventFields) => void;
}) {
  const items = [...fields.tickets, ...fields.addons].filter(charged);
  return (
    <AlertDialog
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      open={next !== undefined}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Price in {next && CURRENCY_LABELS[next].toLowerCase()}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            Clear the prices to set each one again, or keep their numbers as
            they are:
          </AlertDialogDescription>
        </AlertDialogHeader>
        {next && (
          <ul className="bg-muted/60 flex flex-col gap-1 rounded-xl px-3 py-2.5 text-sm">
            {items.map((item) => (
              <li className="flex min-w-0 items-baseline gap-2" key={item.id}>
                <span className="truncate">
                  {firstText(item.name, website.locales) || "Untitled"}
                </span>
                <span className="text-muted-foreground ml-auto shrink-0">
                  {formatPrice(item.price, fields.currency)} →{" "}
                  {formatPrice(item.price, next)}
                </span>
              </li>
            ))}
          </ul>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              if (next) {
                onChange({ currency: next });
              }
            }}
            variant="outline"
          >
            Keep the numbers
          </AlertDialogAction>
          <AlertDialogAction
            onClick={() => {
              if (next) {
                onSave((current) => inCurrency(current, next));
              }
            }}
          >
            Clear prices
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** The event's VAT rate, saved once focus leaves it and it reads as one. */
function VatField({
  fields,
  editable,
  onChange,
}: {
  fields: EventFields;
  editable: boolean;
  onChange: (change: Partial<EventFields>) => void;
}) {
  const id = useId();
  const [typed, setTyped] = useState<string>();
  const [wrong, setWrong] = useState(false);
  const commit = () => {
    if (typed === undefined) {
      return;
    }
    const value = typed.trim();
    const vat = value ? parseRate(value) : undefined;
    if (value && vat === undefined) {
      setWrong(true);
      return;
    }
    setWrong(false);
    setTyped(undefined);
    if (vat !== fields.vat) {
      onChange({ vat });
    }
  };
  // A rate typed and not saved yet saves when the page goes, too.
  const flush = useEffectEvent(commit);
  useEffect(() => () => flush(), []);
  return (
    <Field
      hint={
        wrong ? (
          <Problem>Write it like 22 or 5.5.</Problem>
        ) : (
          "Included in the prices, for invoices. Tickets and add-ons can have their own."
        )
      }
      id={id}
      label="VAT"
    >
      <RateInput
        id={id}
        invalid={wrong}
        onBlur={commit}
        onChange={setTyped}
        placeholder="Not set"
        readOnly={!editable}
        value={typed ?? fields.vat ?? ""}
      />
    </Field>
  );
}

function SalesSection({
  website,
  fields,
  editable,
  published,
  onType,
  onTyped,
  onChange,
  onSave,
}: {
  website: WebsiteConfig;
  fields: EventFields;
  editable: boolean;
  /** Whether the event has ever been on sale. */
  published: boolean;
  onType: (typed: Typed) => void;
  onTyped: () => void;
  onChange: (change: Partial<EventFields>) => void;
  onSave: (change: (fields: EventFields) => EventFields) => void;
}) {
  const id = useId();
  const { locales } = website;
  // Kept while a dialog closes, so it doesn't empty as it fades.
  const [editing, setEditing] = useState<Editing>();
  const [open, setOpen] = useState(false);
  const [currency, setCurrency] = useState<TicketCurrency>();

  const edit = (next: Editing) => {
    setEditing(next);
    setOpen(true);
  };
  const close = () => setOpen(false);

  const pickCurrency = (next: TicketCurrency) => {
    if (next === fields.currency) {
      return;
    }
    if ([...fields.tickets, ...fields.addons].some(charged)) {
      setCurrency(next);
    } else {
      onChange({ currency: next });
    }
  };

  return (
    <>
      <Section title="Sales">
        <div className="grid gap-x-4 gap-y-6 sm:grid-cols-2">
          <Field
            hint={
              fields.currency === "SATS"
                ? "Buyers see what it comes to in euros beside each price."
                : undefined
            }
            id={`${id}-currency`}
            label="Prices in"
          >
            <Select
              disabled={!editable}
              items={TICKET_CURRENCIES.map((value) => ({
                label: CURRENCY_LABELS[value],
                value,
              }))}
              onValueChange={(next: TicketCurrency | null) => {
                if (next) {
                  pickCurrency(next);
                }
              }}
              value={fields.currency}
            >
              <SelectTrigger className="w-full" id={`${id}-currency`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TICKET_CURRENCIES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {CURRENCY_LABELS[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field
            hint="The most tickets sold in all. Leave it empty for no limit."
            id={`${id}-capacity`}
            label="Event capacity"
          >
            <CountInput
              id={`${id}-capacity`}
              onBlur={onTyped}
              onChange={(typed) => onType({ capacity: readCount(typed) })}
              readOnly={!editable}
              value={
                fields.capacity === undefined ? "" : String(fields.capacity)
              }
            />
          </Field>
          <VatField editable={editable} fields={fields} onChange={onChange} />
        </div>
      </Section>
      <Section
        action={
          editable && (
            <Button
              onClick={() =>
                edit({ isNew: true, item: newTicket(fields), type: "ticket" })
              }
              size="sm"
              variant="outline"
            >
              <PlusIcon />
              New ticket
            </Button>
          )
        }
        title="Tickets"
      >
        {fields.tickets.length === 0 ? (
          <EmptyList>
            {editable
              ? "No tickets yet. Add the kinds buyers pick from, like General admission and VIP."
              : "No tickets yet."}
          </EmptyList>
        ) : (
          <SortableItems
            editable={editable}
            group="tickets"
            items={fields.tickets}
            label={(ticket) =>
              firstText(ticket.name, locales) || "untitled ticket"
            }
            onMove={(ids) =>
              onSave((current) => ({
                ...current,
                tickets: inOrder(current.tickets, ids),
              }))
            }
            render={(ticket) => (
              <ItemRow
                aside={formatPrice(ticket.price, fields.currency)}
                details={ticketDetails(fields, ticket, locales)}
                name={firstText(ticket.name, locales)}
                onOpen={
                  editable
                    ? () => edit({ isNew: false, item: ticket, type: "ticket" })
                    : undefined
                }
                placeholder="Untitled ticket"
                translation={translationNote(
                  ticket.name,
                  [{ name: "Description", texts: [ticket.description] }],
                  locales
                )}
                unfinished={!isPrice(fields.currency, ticket.price)}
              />
            )}
          />
        )}
      </Section>
      <Section
        action={
          editable && (
            <Button
              onClick={() =>
                edit({ isNew: true, item: newAddon(), type: "addon" })
              }
              size="sm"
              variant="outline"
            >
              <PlusIcon />
              New add-on
            </Button>
          )
        }
        title="Add-ons"
      >
        {fields.addons.length === 0 ? (
          <EmptyList>
            {editable
              ? "No add-ons yet. Offer extras with a ticket, like a workshop or dinner seats."
              : "No add-ons yet."}
          </EmptyList>
        ) : (
          <SortableItems
            editable={editable}
            group="addons"
            items={fields.addons}
            label={(addon) =>
              firstText(addon.name, locales) || "untitled add-on"
            }
            onMove={(ids) =>
              onSave((current) => ({
                ...current,
                addons: inOrder(current.addons, ids),
              }))
            }
            render={(addon) => (
              <ItemRow
                aside={formatPrice(addon.price, fields.currency)}
                details={addonDetails(fields, addon, locales)}
                name={firstText(addon.name, locales)}
                onOpen={
                  editable
                    ? () => edit({ isNew: false, item: addon, type: "addon" })
                    : undefined
                }
                placeholder="Untitled add-on"
                translation={translationNote(
                  addon.name,
                  [{ name: "Description", texts: [addon.description] }],
                  locales
                )}
                unfinished={!isPrice(fields.currency, addon.price)}
              />
            )}
          />
        )}
      </Section>
      {editing?.type === "ticket" && (
        <TicketDialog
          fields={fields}
          isNew={editing.isNew}
          onDelete={() => {
            close();
            onSave((current) => withoutTicket(current, editing.item.id));
          }}
          onOpenChange={setOpen}
          onSave={(ticket) => {
            close();
            onSave((current) => withTicket(current, ticket));
          }}
          open={open}
          published={published}
          ticket={editing.item}
          website={website}
        />
      )}
      {editing?.type === "addon" && (
        <AddonDialog
          addon={editing.item}
          fields={fields}
          isNew={editing.isNew}
          onDelete={() => {
            close();
            onSave((current) => withoutAddon(current, editing.item.id));
          }}
          onOpenChange={setOpen}
          onSave={(addon, offeredWith) => {
            close();
            onSave((current) => withAddon(current, addon, offeredWith));
          }}
          open={open}
          published={published}
          website={website}
        />
      )}
      <CurrencyDialog
        fields={fields}
        next={currency}
        onChange={onChange}
        onClose={() => setCurrency(undefined)}
        onSave={onSave}
        website={website}
      />
    </>
  );
}

/** Enter ends typing a one-line text, which saves it, as leaving it does. */
function blurOnEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key === "Enter" && !event.nativeEvent.isComposing) {
    event.preventDefault();
    event.currentTarget.blur();
  }
}

/** The event's name in the main language, as its heading, typed into in place. */
function NameHeading({
  website,
  fields,
  editable,
  onType,
  onTyped,
}: {
  website: WebsiteConfig;
  fields: EventFields;
  editable: boolean;
  onType: (typed: Typed) => void;
  onTyped: () => void;
}) {
  const [main = ""] = website.locales;
  return (
    <textarea
      aria-label={`Name in ${languageName(main)}`}
      className={cn(
        TITLE,
        "placeholder:text-muted-foreground/60 field-sizing-content w-full resize-none bg-transparent text-balance outline-none"
      )}
      lang={main}
      onBlur={onTyped}
      onChange={(event) =>
        onType({
          title: withText(
            fields.title,
            main,
            event.target.value.replaceAll(/\s*\n\s*/gu, " ")
          ),
        })
      }
      onKeyDown={blurOnEnter}
      placeholder="Untitled event"
      readOnly={!editable}
      rows={1}
      value={fields.title[main] ?? ""}
    />
  );
}

/**
 * An event a website sells tickets for: its details, what buyers read, its
 * pricing, tickets and add-ons, what checkout asks and the voucher codes it
 * takes, in every language the website publishes. Changes save as a draft;
 * publishing puts the draft on sale.
 */
export function EventView({ project, website, event, pubkey }: EventViewProps) {
  const editable = canEdit(project, pubkey);
  const base = currentVersion(event) ?? blankEvent(event.id, "UTC");
  // Typed and not saved yet: shown over what's saved until focus leaves the field.
  const [edits, setEdits] = useState<Typed>({});
  const pending = useRef<Typed>({});
  const fields: EventFields = { ...base, ...edits };
  const published = event.publishedEvent !== undefined;

  const save = (change: (current: EventFields) => EventFields) =>
    updateEvent(project, event.id, change);

  const type = (typed: Typed) => {
    pending.current = { ...pending.current, ...typed };
    setEdits(pending.current);
  };

  /** Saves what was typed, if anything; the saved version shows from then on. */
  const settle = () => {
    const typed = pending.current;
    pending.current = {};
    setEdits({});
    if (Object.keys(typed).length > 0) {
      save((current) => ({ ...current, ...typed }));
    }
  };

  // Leaving the event, the page or the app keeps what was typed.
  const flush = useEffectEvent(settle);
  useEffect(() => {
    const keep = (leaving: BeforeUnloadEvent) => {
      if (Object.keys(pending.current).length > 0) {
        flush();
        leaving.preventDefault();
      }
    };
    const hidden = () => {
      if (document.visibilityState === "hidden") {
        flush();
      }
    };
    addEventListener("beforeunload", keep);
    document.addEventListener("visibilitychange", hidden);
    const stop = onLeave(() => flush());
    return () => {
      removeEventListener("beforeunload", keep);
      document.removeEventListener("visibilitychange", hidden);
      stop();
      flush();
    };
  }, []);

  const change = (next: Partial<EventFields>) => {
    settle();
    save((current) => ({ ...current, ...next }));
  };

  const saveWith = (next: (current: EventFields) => EventFields) => {
    settle();
    save(next);
  };

  const publishNow = async () => {
    settle();
    const latest = currentEvent(project, event.id) ?? event;
    if (await publishEvent(project, latest)) {
      toast.success(
        `${event.published ? "Updated" : "Published"} on ${website.name}`
      );
    }
  };

  const when = formatWhen(fields);
  const meta = [
    when && `${when}, ${zoneCity(fields.timezone)} time`,
    fields.venue.trim(),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <TopBar crumbs={crumbsFor(project, website, event)}>
        <EventMenu
          editable={editable}
          event={event}
          project={project}
          website={website}
        />
      </TopBar>
      <PublishBar
        editable={editable}
        event={event}
        fields={fields}
        onPublish={publishNow}
        project={project}
        typing={Object.keys(edits).length > 0}
        website={website}
      />
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-12 px-4 pt-6 pb-16 sm:px-6 sm:pt-10">
        <header className="flex flex-col gap-2">
          <NameHeading
            editable={editable}
            fields={fields}
            onType={type}
            onTyped={settle}
            website={website}
          />
          <p className="text-muted-foreground text-sm">
            {meta ||
              `Sold on ${website.name}, in ${website.locales.map(languageName).join(" and ")}.`}
          </p>
        </header>
        <DetailsSection
          editable={editable}
          fields={fields}
          onChange={change}
          onType={type}
          onTyped={settle}
          website={website}
        />
        <BuyersSection
          editable={editable}
          fields={fields}
          onType={type}
          onTyped={settle}
          website={website}
        />
        <SalesSection
          editable={editable}
          fields={fields}
          onChange={change}
          onSave={saveWith}
          onType={type}
          onTyped={settle}
          published={published}
          website={website}
        />
        <QuestionsSection
          editable={editable}
          fields={fields}
          onSave={saveWith}
          published={published}
          website={website}
        />
        <VouchersSection
          editable={editable}
          fields={fields}
          onSave={saveWith}
          published={published}
          website={website}
        />
      </main>
    </>
  );
}
