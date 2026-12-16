import type { FormEvent, ReactNode } from "react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { WebsiteConfig } from "@/config";
import {
  CountInput,
  DateTimeInput,
  Field,
  PriceInput,
  readCount,
  TranslatedText,
} from "@/features/tickets/ticket-fields";
import { formatPrice, languageName } from "@/features/tickets/tickets-context";
import type { Addon, EventFields, Texts, Ticket } from "@/lib/tickets";
import {
  firstText,
  MAX_PER_TICKET,
  parsePrice,
  textIn,
  ticketsOffering,
} from "@/lib/tickets";

/** What the dialogs share: a name, a description and a price, checked the same way. */
interface Basics {
  name: Texts;
  description: Texts;
  price: string;
  capacity: string;
}

function basicsOf(item?: Ticket | Addon): Basics {
  return {
    capacity: item?.capacity === undefined ? "" : String(item.capacity),
    description: item?.description ?? {},
    name: item?.name ?? {},
    price: item?.price ?? "",
  };
}

/** What a price that can't be read should look like, by currency. */
const PRICE_HELP: Record<EventFields["currency"], string> = {
  EUR: "Write it like 49 or 49.50.",
  SATS: "Sats are whole: write it like 21000.",
  USD: "Write it like 49 or 49.50.",
};

/** Why the basics can't be saved yet, by field. */
function basicsProblems(
  basics: Basics,
  fields: EventFields,
  main: string
): { name?: string; price?: string } {
  const price = basics.price.trim();
  const unreadable = price && parsePrice(fields.currency, price) === undefined;
  return {
    name: textIn(basics.name, main)
      ? undefined
      : `Name it in ${languageName(main)}.`,
    price: unreadable ? PRICE_HELP[fields.currency] : undefined,
  };
}

/** The price as kept: read from what was typed, or nothing yet. */
function keptPrice(basics: Basics, fields: EventFields): string {
  const price = basics.price.trim();
  return price ? (parsePrice(fields.currency, price) ?? price) : "";
}

function BasicsFields({
  idPrefix,
  website,
  fields,
  basics,
  problems,
  capacityLabel,
  capacityHint,
  onChange,
  children,
}: {
  idPrefix: string;
  website: WebsiteConfig;
  fields: EventFields;
  basics: Basics;
  problems: { name?: string; price?: string };
  capacityLabel: string;
  capacityHint: string;
  onChange: (basics: Basics) => void;
  /** Fields that go beside the capacity. */
  children?: ReactNode;
}) {
  const [touched, setTouched] = useState(false);
  return (
    <>
      <Field
        hint={
          touched && problems.name ? (
            <span className="text-destructive">{problems.name}</span>
          ) : undefined
        }
        id={`${idPrefix}-name`}
        label="Name"
      >
        <TranslatedText
          autoFocus
          id={`${idPrefix}-name`}
          locales={website.locales}
          onBlur={() => setTouched(true)}
          onChange={(name) => onChange({ ...basics, name })}
          value={basics.name}
        />
      </Field>
      <Field
        hint="Optional. Shown under the name."
        id={`${idPrefix}-description`}
        label="Description"
      >
        <TranslatedText
          id={`${idPrefix}-description`}
          locales={website.locales}
          multiline
          onChange={(description) => onChange({ ...basics, description })}
          value={basics.description}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          hint={
            problems.price ? (
              <span className="text-destructive">{problems.price}</span>
            ) : (
              basics.price.trim() &&
              formatPrice(keptPrice(basics, fields), fields.currency)
            )
          }
          id={`${idPrefix}-price`}
          label="Price"
        >
          <PriceInput
            currency={fields.currency}
            id={`${idPrefix}-price`}
            invalid={problems.price !== undefined}
            onChange={(price) => onChange({ ...basics, price })}
            value={basics.price}
          />
        </Field>
        <Field
          hint={capacityHint}
          id={`${idPrefix}-capacity`}
          label={capacityLabel}
        >
          <CountInput
            id={`${idPrefix}-capacity`}
            onChange={(capacity) => onChange({ ...basics, capacity })}
            value={basics.capacity}
          />
        </Field>
        {children}
      </div>
    </>
  );
}

/** Ticks one of a list of things on or off, with what it is beside it. */
function PickList({
  label,
  items,
  picked,
  onPick,
  empty,
}: {
  label: string;
  items: { id: string; name: string; detail: string }[];
  picked: readonly string[];
  onPick: (id: string, on: boolean) => void;
  empty: string;
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      {items.length === 0 ? (
        <p className="text-muted-foreground bg-muted/60 rounded-xl px-3 py-2.5 text-xs">
          {empty}
        </p>
      ) : (
        <ul className="-mx-2 flex flex-col">
          {items.map((item) => (
            <li key={item.id}>
              <label className="hover:bg-muted flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 transition-colors duration-150">
                <Checkbox
                  checked={picked.includes(item.id)}
                  onCheckedChange={(on) => onPick(item.id, on)}
                />
                <span className="min-w-0 grow truncate text-sm">
                  {item.name}
                </span>
                <span className="text-muted-foreground shrink-0 text-xs">
                  {item.detail}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}

function toggled(list: readonly string[], id: string, on: boolean): string[] {
  const others = list.filter((each) => each !== id);
  return on ? [...others, id] : others;
}

function ItemFooter({
  canSave,
  onDelete,
  deleteLabel,
}: {
  canSave: boolean;
  onDelete?: () => void;
  deleteLabel: string;
}) {
  return (
    <DialogFooter>
      {onDelete && (
        <Button
          className="text-destructive hover:text-destructive sm:mr-auto"
          onClick={onDelete}
          type="button"
          variant="ghost"
        >
          {deleteLabel}
        </Button>
      )}
      <DialogClose render={<Button type="button" variant="outline" />}>
        Cancel
      </DialogClose>
      <Button disabled={!canSave} type="submit">
        Save
      </Button>
    </DialogFooter>
  );
}

interface TicketFormProps {
  website: WebsiteConfig;
  fields: EventFields;
  /** The ticket to change, or none for a new one, which this is a blank of. */
  ticket: Ticket;
  isNew: boolean;
  onSave: (ticket: Ticket) => void;
  onDelete: () => void;
}

function TicketForm({
  website,
  fields,
  ticket,
  isNew,
  onSave,
  onDelete,
}: TicketFormProps) {
  const id = useId();
  const [main = ""] = website.locales;
  const [basics, setBasics] = useState(() => basicsOf(ticket));
  const [saleStart, setSaleStart] = useState(ticket.saleStart ?? "");
  const [saleEnd, setSaleEnd] = useState(ticket.saleEnd ?? "");
  const [addons, setAddons] = useState(ticket.addons);
  const problems = basicsProblems(basics, fields, main);
  const backwards = Boolean(saleStart && saleEnd && saleEnd <= saleStart);
  const canSave = !(problems.name || problems.price || backwards);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSave) {
      return;
    }
    onSave({
      ...ticket,
      addons,
      capacity: readCount(basics.capacity),
      description: basics.description,
      name: basics.name,
      price: keptPrice(basics, fields),
      saleEnd: saleEnd || undefined,
      saleStart: saleStart || undefined,
    });
  };

  return (
    <form className="flex flex-col gap-5" onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>{isNew ? "New ticket" : "Edit ticket"}</DialogTitle>
        <DialogDescription>
          A kind of ticket buyers pick, like General admission or VIP.
        </DialogDescription>
      </DialogHeader>
      <BasicsFields
        basics={basics}
        capacityHint="Tickets of this kind to sell."
        capacityLabel="Quantity"
        fields={fields}
        idPrefix={id}
        onChange={setBasics}
        problems={problems}
        website={website}
      />
      <Field
        hint={
          backwards ? (
            <span className="text-destructive">
              It has to come off sale after it goes on sale.
            </span>
          ) : (
            `Optional, in ${fields.timezone}. Without them, it sells for as long as the event is published.`
          )
        }
        id={`${id}-sale`}
        label="On sale"
      >
        <div className="flex flex-col gap-1.5">
          <DateTimeInput
            clearable
            defaultTime="00:00"
            id={`${id}-sale`}
            onChange={setSaleStart}
            placeholder="From publishing"
            value={saleStart}
          />
          <DateTimeInput
            clearable
            defaultTime="23:59"
            onChange={setSaleEnd}
            placeholder="Until the event"
            value={saleEnd}
          />
        </div>
      </Field>
      <PickList
        empty="No add-ons yet. Add them under Add-ons, then pick them here."
        items={fields.addons.map((addon) => ({
          detail: formatPrice(addon.price, fields.currency),
          id: addon.id,
          name: firstText(addon.name, website.locales) || "Untitled add-on",
        }))}
        label="Add-ons buyers can add"
        onPick={(addon, on) => setAddons(toggled(addons, addon, on))}
        picked={addons}
      />
      <ItemFooter
        canSave={canSave}
        deleteLabel="Delete ticket"
        onDelete={isNew ? undefined : onDelete}
      />
    </form>
  );
}

/** Adds a ticket to the event, or changes one. */
export function TicketDialog({
  open,
  onOpenChange,
  ...props
}: TicketFormProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="sm:max-w-lg">
        <TicketForm key={props.ticket.id} {...props} />
      </DialogContent>
    </Dialog>
  );
}

interface AddonFormProps {
  website: WebsiteConfig;
  fields: EventFields;
  addon: Addon;
  isNew: boolean;
  onSave: (addon: Addon, offeredWith: string[]) => void;
  onDelete: () => void;
}

function AddonForm({
  website,
  fields,
  addon,
  isNew,
  onSave,
  onDelete,
}: AddonFormProps) {
  const id = useId();
  const [main = ""] = website.locales;
  const [basics, setBasics] = useState(() => basicsOf(addon));
  const [perTicket, setPerTicket] = useState(String(addon.perTicket));
  const [offeredWith, setOfferedWith] = useState(() =>
    isNew
      ? fields.tickets.map((ticket) => ticket.id)
      : ticketsOffering(fields, addon.id).map((ticket) => ticket.id)
  );
  const problems = basicsProblems(basics, fields, main);
  const most = readCount(perTicket);
  const tooMany = most === undefined || most > MAX_PER_TICKET;
  const canSave = !(problems.name || problems.price || tooMany);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSave) {
      return;
    }
    onSave(
      {
        ...addon,
        capacity: readCount(basics.capacity),
        description: basics.description,
        name: basics.name,
        perTicket: most ?? 1,
        price: keptPrice(basics, fields),
      },
      offeredWith
    );
  };

  return (
    <form className="flex flex-col gap-5" onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>{isNew ? "New add-on" : "Edit add-on"}</DialogTitle>
        <DialogDescription>
          Something buyers can add to a ticket, like a workshop or dinner seats.
        </DialogDescription>
      </DialogHeader>
      <BasicsFields
        basics={basics}
        capacityHint="Across every ticket."
        capacityLabel="Quantity"
        fields={fields}
        idPrefix={id}
        onChange={setBasics}
        problems={problems}
        website={website}
      >
        <Field
          className="sm:col-span-2"
          hint={
            tooMany ? (
              <span className="text-destructive">
                From 1 to {MAX_PER_TICKET}.
              </span>
            ) : (
              "How many one ticket can come with: 2 lets a buyer bring a guest to dinner."
            )
          }
          id={`${id}-per-ticket`}
          label="Most per ticket"
        >
          <CountInput
            id={`${id}-per-ticket`}
            onChange={setPerTicket}
            placeholder="1"
            value={perTicket}
          />
        </Field>
      </BasicsFields>
      <PickList
        empty="No tickets yet. Add one under Tickets first."
        items={fields.tickets.map((ticket) => ({
          detail: formatPrice(ticket.price, fields.currency),
          id: ticket.id,
          name: firstText(ticket.name, website.locales) || "Untitled ticket",
        }))}
        label="Offered with"
        onPick={(ticket, on) =>
          setOfferedWith(toggled(offeredWith, ticket, on))
        }
        picked={offeredWith}
      />
      <ItemFooter
        canSave={canSave}
        deleteLabel="Delete add-on"
        onDelete={isNew ? undefined : onDelete}
      />
    </form>
  );
}

/** Adds an add-on to the event, or changes one, and picks the tickets it comes with. */
export function AddonDialog({
  open,
  onOpenChange,
  ...props
}: AddonFormProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="sm:max-w-lg">
        <AddonForm key={props.addon.id} {...props} />
      </DialogContent>
    </Dialog>
  );
}
