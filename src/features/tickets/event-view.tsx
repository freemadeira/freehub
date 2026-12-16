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
import type { ReactNode } from "react";
import { useId, useRef, useState } from "react";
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
import { AddonDialog, TicketDialog } from "@/features/tickets/item-dialogs";
import {
  CountInput,
  DateTimeInput,
  Field,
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
} from "@/features/tickets/tickets-context";
import { canEdit } from "@/lib/model";
import type { Project } from "@/lib/project";
import {
  deleteEvent,
  publishEvent,
  unpublishEvent,
  updateEvent,
  currentEvent,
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
  missingTexts,
  newAddon,
  newTicket,
  publishProblem,
  TICKET_CURRENCIES,
  textIn,
  ticketsOffering,
  withAddon,
  withoutAddon,
  withoutTicket,
  withTicket,
} from "@/lib/tickets";

const TIME_ZONES = Intl.supportedValuesOf("timeZone");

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
    <p
      className="text-xs text-amber-600 dark:text-amber-400"
      title={`The website shows those in ${languageName(main)} instead.`}
    >
      {missing
        .map(
          ([locale, count]) =>
            `${count} ${count === 1 ? "text" : "texts"} not in ${languageName(locale)}`
        )
        .join(" · ")}
    </p>
  );
}

/** Above the page: where the event stands, and putting it on sale or taking it off. */
function PublishBar({
  project,
  website,
  event,
  fields,
  editable,
  onPublish,
}: {
  project: Project;
  website: WebsiteConfig;
  event: TicketedEvent;
  fields: EventFields;
  editable: boolean;
  onPublish: () => void;
}) {
  const [stopping, setStopping] = useState(false);
  const status = eventStatus(event);
  const problem =
    publishProblem(fields, website.locales) ??
    (status === "published" ? "Nothing new to publish." : undefined);
  const name = eventName(event, website);
  return (
    <div className="bg-background/85 sticky top-14 z-20 flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 backdrop-blur-md sm:px-6">
      <div className="flex min-w-0 flex-col">
        <StatusLine event={event} />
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
            {problem && status !== "published" && (
              <span className="text-muted-foreground truncate px-2 text-sm max-sm:hidden">
                {problem}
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
            <Button
              disabled={problem !== undefined}
              onClick={onPublish}
              size="sm"
              title={problem}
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

/** The time zones to pick from, with the event's own even if this browser doesn't know it. */
function timeZones(current: string): string[] {
  return TIME_ZONES.includes(current) ? TIME_ZONES : [current, ...TIME_ZONES];
}

/** The fields typed into, kept here until focus leaves them. */
type Typed = Partial<Pick<EventFields, "title" | "description" | "venue">>;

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
  return (
    <Section title="Details">
      <div className="flex flex-col gap-6">
        <Field id={`${id}-name`} label="Name">
          <TranslatedText
            disabled={!editable}
            id={`${id}-name`}
            locales={website.locales}
            onBlur={onTyped}
            onChange={(title: Texts) => onType({ title })}
            placeholder="What buyers see it called"
            value={fields.title}
          />
        </Field>
        <Field
          hint="Shown on the event’s page, above its tickets."
          id={`${id}-description`}
          label="Description"
        >
          <TranslatedText
            disabled={!editable}
            id={`${id}-description`}
            locales={website.locales}
            multiline
            onBlur={onTyped}
            onChange={(description: Texts) => onType({ description })}
            placeholder="What it’s about, and who it’s for."
            value={fields.description}
          />
        </Field>
        <div className="grid gap-x-4 gap-y-6 sm:grid-cols-2">
          <Field id={`${id}-start`} label="Starts">
            <DateTimeInput
              defaultTime="09:00"
              disabled={!editable}
              id={`${id}-start`}
              onChange={(start) => onChange({ start })}
              value={fields.start}
            />
          </Field>
          <Field id={`${id}-end`} label="Ends">
            <DateTimeInput
              defaultTime="18:00"
              disabled={!editable}
              id={`${id}-end`}
              onChange={(end) => onChange({ end })}
              value={fields.end}
            />
          </Field>
          <Field
            hint="Times on this page are in it."
            id={`${id}-zone`}
            label="Time zone"
          >
            <Select
              disabled={!editable}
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
                  <SelectItem key={zone} value={zone}>
                    {zone.replaceAll("_", " ")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id={`${id}-venue`} label="Venue">
            <Input
              autoComplete="off"
              disabled={!editable}
              id={`${id}-venue`}
              onBlur={onTyped}
              onChange={(event) => onType({ venue: event.target.value })}
              placeholder="Where it happens"
              value={fields.venue}
            />
          </Field>
        </div>
      </div>
    </Section>
  );
}

/** A ticket or add-on in a list: its name and what's set about it, opened to edit. */
function ItemRow({
  name,
  placeholder,
  details,
  price,
  untranslated,
  onOpen,
}: {
  name: string;
  placeholder: string;
  details: string[];
  price: string;
  /** Languages its name isn't in yet. */
  untranslated: string[];
  onOpen?: () => void;
}) {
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
        {(details.length > 0 || untranslated.length > 0) && (
          <span className="text-muted-foreground truncate text-xs">
            {details.join(" · ")}
            {untranslated.length > 0 && (
              <span className="text-amber-600 dark:text-amber-400">
                {details.length > 0 && " · "}
                Not in {untranslated.map(languageName).join(" or ")}
              </span>
            )}
          </span>
        )}
      </span>
      <span className="shrink-0 text-sm font-medium">{price}</span>
    </>
  );
  const row = "flex w-full items-center gap-4 rounded-xl px-3 py-3 text-left";
  return (
    <li>
      {onOpen ? (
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
      )}
    </li>
  );
}

/** A quiet box for a list with nothing in it yet. */
function EmptyList({ children }: { children: ReactNode }) {
  return (
    <p className="text-muted-foreground bg-muted/60 rounded-2xl px-4 py-6 text-center text-sm">
      {children}
    </p>
  );
}

/** The languages a text written in the main one isn't in yet. */
function missingLanguages(texts: Texts, locales: readonly string[]): string[] {
  const [main = "", ...others] = locales;
  return textIn(texts, main)
    ? others.filter((locale) => !textIn(texts, locale))
    : [];
}

function ticketDetails(
  fields: EventFields,
  ticket: Ticket,
  locales: readonly string[]
): string[] {
  const details: string[] = [];
  if (ticket.capacity !== undefined) {
    details.push(
      `${ticket.capacity.toLocaleString()} ${ticket.capacity === 1 ? "ticket" : "tickets"}`
    );
  }
  if (ticket.saleStart) {
    details.push(`From ${formatMoment(ticket.saleStart)}`);
  }
  if (ticket.saleEnd) {
    details.push(`Until ${formatMoment(ticket.saleEnd)}`);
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
  details.push(offerSummary(fields, addon, locales));
  return details;
}

/** What a dialog is open for: a ticket or an add-on, new or one there is. */
type Editing =
  | { type: "ticket"; item: Ticket; isNew: boolean }
  | { type: "addon"; item: Addon; isNew: boolean };

/** Something about to be deleted, once its dialog's confirmed. */
type Deleting =
  | { type: "ticket"; item: Ticket }
  | { type: "addon"; item: Addon };

function SalesSection({
  website,
  fields,
  editable,
  onChange,
  onSave,
}: {
  website: WebsiteConfig;
  fields: EventFields;
  editable: boolean;
  onChange: (change: Partial<EventFields>) => void;
  onSave: (change: (fields: EventFields) => EventFields) => void;
}) {
  const id = useId();
  const { locales } = website;
  // Kept while a dialog closes, so it doesn't empty as it fades.
  const [editing, setEditing] = useState<Editing>();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState<Deleting>();
  const [currency, setCurrency] = useState<TicketCurrency>();
  const [capacity, setCapacity] = useState<string>();
  const priced = [...fields.tickets, ...fields.addons].some(
    (item) => item.price && item.price !== "0"
  );

  const edit = (next: Editing) => {
    setEditing(next);
    setOpen(true);
  };
  const close = () => setOpen(false);

  const pickCurrency = (next: TicketCurrency) => {
    if (next === fields.currency) {
      return;
    }
    if (priced) {
      setCurrency(next);
    } else {
      onChange({ currency: next });
    }
  };

  const commitCapacity = () => {
    if (capacity !== undefined) {
      const next = readCount(capacity);
      if (next !== fields.capacity) {
        onChange({ capacity: next });
      }
    }
    setCapacity(undefined);
  };

  return (
    <>
      <Section title="Pricing">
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
            hint="Tickets of every kind together."
            id={`${id}-capacity`}
            label="Event capacity"
          >
            <CountInput
              disabled={!editable}
              id={`${id}-capacity`}
              onBlur={commitCapacity}
              onChange={setCapacity}
              value={
                capacity ??
                (fields.capacity === undefined ? "" : String(fields.capacity))
              }
            />
          </Field>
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
              Add ticket
            </Button>
          )
        }
        title="Tickets"
      >
        {fields.tickets.length === 0 ? (
          <EmptyList>
            No tickets yet. Add the kinds buyers pick from, like General
            admission and VIP.
          </EmptyList>
        ) : (
          <ul className="-mx-3 flex flex-col">
            {fields.tickets.map((ticket) => (
              <ItemRow
                details={ticketDetails(fields, ticket, locales)}
                key={ticket.id}
                name={firstText(ticket.name, locales)}
                onOpen={
                  editable
                    ? () => edit({ isNew: false, item: ticket, type: "ticket" })
                    : undefined
                }
                placeholder="Untitled ticket"
                price={formatPrice(ticket.price, fields.currency)}
                untranslated={missingLanguages(ticket.name, locales)}
              />
            ))}
          </ul>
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
              Add add-on
            </Button>
          )
        }
        title="Add-ons"
      >
        {fields.addons.length === 0 ? (
          <EmptyList>
            No add-ons yet. Offer extras with a ticket, like a workshop or
            dinner seats.
          </EmptyList>
        ) : (
          <ul className="-mx-3 flex flex-col">
            {fields.addons.map((addon) => (
              <ItemRow
                details={addonDetails(fields, addon, locales)}
                key={addon.id}
                name={firstText(addon.name, locales)}
                onOpen={
                  editable
                    ? () => edit({ isNew: false, item: addon, type: "addon" })
                    : undefined
                }
                placeholder="Untitled add-on"
                price={formatPrice(addon.price, fields.currency)}
                untranslated={missingLanguages(addon.name, locales)}
              />
            ))}
          </ul>
        )}
      </Section>
      {editing?.type === "ticket" && (
        <TicketDialog
          fields={fields}
          isNew={editing.isNew}
          onDelete={() => {
            close();
            setDeleting({ item: editing.item, type: "ticket" });
          }}
          onOpenChange={setOpen}
          onSave={(ticket) => {
            close();
            onSave((current) => withTicket(current, ticket));
          }}
          open={open}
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
            setDeleting({ item: editing.item, type: "addon" });
          }}
          onOpenChange={setOpen}
          onSave={(addon, offeredWith) => {
            close();
            onSave((current) => withAddon(current, addon, offeredWith));
          }}
          open={open}
          website={website}
        />
      )}
      <AlertDialog
        onOpenChange={(next) => {
          if (!next) {
            setDeleting(undefined);
          }
        }}
        open={deleting !== undefined}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete{" "}
              {(deleting && firstText(deleting.item.name, locales)) ||
                `this ${deleting?.type === "addon" ? "add-on" : "ticket"}`}
              ?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.type === "addon"
                ? "No ticket offers it any more."
                : "Buyers can’t pick it any more once you publish."}{" "}
              Orders the website already took keep it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deleting) {
                  const { id: gone } = deleting.item;
                  onSave((current) =>
                    deleting.type === "addon"
                      ? withoutAddon(current, gone)
                      : withoutTicket(current, gone)
                  );
                }
                setDeleting(undefined);
              }}
              variant="destructive"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        onOpenChange={(next) => {
          if (!next) {
            setCurrency(undefined);
          }
        }}
        open={currency !== undefined}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Price in {currency && CURRENCY_LABELS[currency].toLowerCase()}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Prices keep their numbers: change each one after, or{" "}
              {formatPrice("100", fields.currency)} becomes{" "}
              {currency && formatPrice("100", currency)}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (currency) {
                  onChange({ currency });
                }
                setCurrency(undefined);
              }}
            >
              Change currency
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/**
 * An event a website sells tickets for: its details, pricing, tickets and
 * add-ons, in every language the website publishes. Changes save as a draft;
 * publishing puts the draft on sale.
 */
export function EventView({ project, website, event, pubkey }: EventViewProps) {
  const editable = canEdit(project, pubkey);
  const base = currentVersion(event) ?? blankEvent(event.id, "UTC");
  // Typed and not saved yet: shown over what's saved until focus leaves the field.
  const [edits, setEdits] = useState<Typed>({});
  const pending = useRef<Typed>({});
  const fields: EventFields = { ...base, ...edits };
  const name = firstText(fields.title, website.locales);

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

  const change = (next: Partial<EventFields>) => {
    settle();
    save((current) => ({ ...current, ...next }));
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
  const meta = [when, fields.venue.trim()].filter(Boolean).join(" · ");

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
        website={website}
      />
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-12 px-4 pt-6 pb-16 sm:px-6 sm:pt-10">
        <header className="flex flex-col gap-2">
          <h1
            className={cn(
              "text-3xl leading-tight font-bold tracking-tight text-balance sm:text-4xl",
              !name && "text-muted-foreground/60"
            )}
          >
            {name || "Untitled event"}
          </h1>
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
        <SalesSection
          editable={editable}
          fields={fields}
          onChange={change}
          onSave={(next) => {
            settle();
            save(next);
          }}
          website={website}
        />
      </main>
    </>
  );
}
