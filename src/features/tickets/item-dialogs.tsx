import type { FormEvent, ReactNode } from "react";
import { useId, useState } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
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
import { Switch } from "@/components/ui/switch";
import type { WebsiteConfig } from "@/config";
import {
  CountInput,
  DateTimeInput,
  Field,
  focusFirstProblem,
  PriceInput,
  Problem,
  RateInput,
  readCount,
  TranslatedText,
} from "@/features/tickets/ticket-fields";
import {
  formatPrice,
  languageName,
  zoneCity,
} from "@/features/tickets/tickets-context";
import type { Addon, EventFields, Texts, Ticket } from "@/lib/tickets";
import {
  firstText,
  MAX_PER_TICKET,
  parsePrice,
  parseRate,
  textIn,
  ticketsOffering,
} from "@/lib/tickets";

/** What the dialogs share: a name, a description and a price, checked the same way. */
interface Basics {
  name: Texts;
  description: Texts;
  price: string;
  capacity: string;
  vat: string;
}

function basicsOf(item?: Ticket | Addon): Basics {
  return {
    capacity: item?.capacity === undefined ? "" : String(item.capacity),
    description: item?.description ?? {},
    name: item?.name ?? {},
    price: item?.price ?? "",
    vat: item?.vat ?? "",
  };
}

/** What a price that can't be read should look like, by currency. */
const PRICE_HELP: Record<EventFields["currency"], string> = {
  EUR: "Write it like 49 or 49.50.",
  SATS: "Sats are whole: write it like 21000.",
  USD: "Write it like 49 or 49.50.",
};

interface BasicsProblems {
  name?: string;
  price?: string;
  vat?: string;
}

/** Why the basics can't be saved yet, by field. */
function basicsProblems(
  basics: Basics,
  fields: EventFields,
  main: string
): BasicsProblems {
  const price = basics.price.trim();
  const unreadable = price && parsePrice(fields.currency, price) === undefined;
  const vat = basics.vat.trim();
  return {
    name: textIn(basics.name, main)
      ? undefined
      : `Name it in ${languageName(main)}.`,
    price: unreadable ? PRICE_HELP[fields.currency] : undefined,
    vat:
      vat && parseRate(vat) === undefined
        ? "Write it like 22 or 5.5."
        : undefined,
  };
}

/** The VAT rate as kept: read from what was typed, or none for the event's. */
function keptVat(basics: Basics): string | undefined {
  const vat = basics.vat.trim();
  return vat ? parseRate(vat) : undefined;
}

/** Whether nothing stops the basics from being saved. */
function basicsReady(problems: BasicsProblems): boolean {
  return !(problems.name || problems.price || problems.vat);
}

/** The price as kept: read from what was typed, or nothing yet. */
function keptPrice(basics: Basics, fields: EventFields): string {
  const price = basics.price.trim();
  return price ? (parsePrice(fields.currency, price) ?? price) : "";
}

/** What the price field says under it: what's wrong, what it comes to, or how to make it free. */
function priceHint(
  basics: Basics,
  fields: EventFields,
  problem: string | undefined
): ReactNode {
  if (problem) {
    return <Problem>{problem}</Problem>;
  }
  return basics.price.trim()
    ? formatPrice(keptPrice(basics, fields), fields.currency)
    : "0 makes it free.";
}

function BasicsFields({
  idPrefix,
  website,
  fields,
  basics,
  problems,
  checked,
  capacityLabel,
  capacityHint,
  onChange,
  children,
}: {
  idPrefix: string;
  website: WebsiteConfig;
  fields: EventFields;
  basics: Basics;
  problems: BasicsProblems;
  /** Whether Save was tried, which shows every problem. */
  checked: boolean;
  capacityLabel: string;
  capacityHint: string;
  onChange: (basics: Basics) => void;
  /** Fields that go between the capacity and the VAT rate. */
  children?: ReactNode;
}) {
  // A price or a rate is checked once focus leaves it, not on every key.
  const [priced, setPriced] = useState(false);
  const [rated, setRated] = useState(false);
  const priceProblem = checked || priced ? problems.price : undefined;
  const vatProblem = checked || rated ? problems.vat : undefined;
  return (
    <>
      <Field
        hint={checked && problems.name && <Problem>{problems.name}</Problem>}
        id={`${idPrefix}-name`}
        label="Name"
      >
        <TranslatedText
          autoFocus
          id={`${idPrefix}-name`}
          invalid={checked && problems.name !== undefined}
          locales={website.locales}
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
          hint={priceHint(basics, fields, priceProblem)}
          id={`${idPrefix}-price`}
          label="Price"
        >
          <PriceInput
            currency={fields.currency}
            id={`${idPrefix}-price`}
            invalid={priceProblem !== undefined}
            onBlur={() => setPriced(true)}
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
        <Field
          hint={
            vatProblem ? (
              <Problem>{vatProblem}</Problem>
            ) : (
              `Included in the price. Leave it empty for the event’s${fields.vat ? `, ${fields.vat}%` : ""}.`
            )
          }
          id={`${idPrefix}-vat`}
          label="VAT"
        >
          <RateInput
            id={`${idPrefix}-vat`}
            invalid={vatProblem !== undefined}
            onBlur={() => setRated(true)}
            onChange={(vat) => onChange({ ...basics, vat })}
            placeholder={
              fields.vat ? `${fields.vat} (the event’s)` : "The event’s"
            }
            value={basics.vat}
          />
        </Field>
      </div>
    </>
  );
}

/** Ticks one of a list of things on or off, with what it is beside it. */
export function PickList({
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

export function toggled(
  list: readonly string[],
  id: string,
  on: boolean
): string[] {
  const others = list.filter((each) => each !== id);
  return on ? [...others, id] : others;
}

/** What deleting a ticket or an add-on asks first, over its dialog, so going back keeps what's typed. */
interface Deleting {
  label: string;
  title: string;
  description: string;
  onDelete: () => void;
}

export function ItemFooter({
  submitLabel,
  deleting,
}: {
  submitLabel: string;
  /** For one there is: deleting it. */
  deleting?: Deleting;
}) {
  return (
    <DialogFooter>
      {deleting && (
        <AlertDialog>
          <AlertDialogTrigger
            render={
              <Button
                className="sm:mr-auto"
                type="button"
                variant="destructive"
              />
            }
          >
            {deleting.label}
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{deleting.title}</AlertDialogTitle>
              <AlertDialogDescription>
                {deleting.description}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => deleting.onDelete()}
                variant="destructive"
              >
                {deleting.label}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
      <DialogClose render={<Button type="button" variant="ghost" />}>
        Cancel
      </DialogClose>
      <Button type="submit">{submitLabel}</Button>
    </DialogFooter>
  );
}

/** What deleting says about orders: only once the event's been on sale. */
function ordersNote(published: boolean): string {
  return published ? " Orders the website already took keep it." : "";
}

/** What deleting says about the questions and vouchers that name the item, which lose it. */
function namedNote(fields: EventFields, id: string, main: string): string {
  const names = [
    ...fields.questions
      .filter((question) => question.items.includes(id))
      .map((question) => textIn(question.label, main) || "Untitled question"),
    ...fields.vouchers
      .filter((voucher) => voucher.tickets.includes(id))
      .map((voucher) => voucher.name.trim() || "Untitled vouchers"),
  ];
  return names.length > 0 ? ` It comes off ${names.join(", ")}.` : "";
}

/** A switch with what it does beside it, and a word on what that means. */
export function SwitchRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    // oxlint-disable-next-line jsx-a11y/label-has-associated-control -- the switch renders its own input
    <label className="hover:bg-muted -mx-2 flex cursor-pointer items-start gap-3 rounded-xl px-2 py-2 transition-colors duration-150">
      <Switch checked={checked} className="mt-0.5" onCheckedChange={onChange} />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-muted-foreground text-xs">{hint}</span>
      </span>
    </label>
  );
}

interface TicketFormProps {
  website: WebsiteConfig;
  fields: EventFields;
  /** The ticket to change, or a blank one to add. */
  ticket: Ticket;
  isNew: boolean;
  /** Whether the event has been on sale, so orders may name the ticket. */
  published: boolean;
  onSave: (ticket: Ticket) => void;
  onDelete: () => void;
}

/** What the limits per order say under them: what's wrong, or what they mean. */
function limitsHint(wrong: boolean): ReactNode {
  return wrong ? (
    <Problem>The fewest can’t be more than the most.</Problem>
  ) : (
    "How many of it one order can have."
  );
}

function TicketForm({
  website,
  fields,
  ticket,
  isNew,
  published,
  onSave,
  onDelete,
}: TicketFormProps) {
  const id = useId();
  const [main = ""] = website.locales;
  const [basics, setBasics] = useState(() => basicsOf(ticket));
  const [saleStart, setSaleStart] = useState(ticket.saleStart ?? "");
  const [saleEnd, setSaleEnd] = useState(ticket.saleEnd ?? "");
  const [addons, setAddons] = useState(ticket.addons);
  const [fewest, setFewest] = useState(
    ticket.minPerOrder === undefined ? "" : String(ticket.minPerOrder)
  );
  const [most, setMost] = useState(
    ticket.maxPerOrder === undefined ? "" : String(ticket.maxPerOrder)
  );
  const [paused, setPaused] = useState(ticket.paused);
  const [voucherOnly, setVoucherOnly] = useState(ticket.voucherOnly);
  const [checked, setChecked] = useState(false);
  // Checked once focus leaves them, not while the second digit is still to come.
  const [limited, setLimited] = useState(false);
  const problems = basicsProblems(basics, fields, main);
  const backwards = Boolean(saleStart && saleEnd && saleEnd <= saleStart);
  const min = readCount(fewest);
  const max = readCount(most);
  const tooFew = min !== undefined && max !== undefined && min > max;
  const limitsWrong = (checked || limited) && tooFew;
  const name = textIn(ticket.name, main);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (!basicsReady(problems) || backwards || tooFew) {
      focusFirstProblem(event.currentTarget as HTMLFormElement);
      return;
    }
    onSave({
      ...ticket,
      addons,
      capacity: readCount(basics.capacity),
      description: basics.description,
      maxPerOrder: max,
      minPerOrder: min,
      name: basics.name,
      paused,
      price: keptPrice(basics, fields),
      saleEnd: saleEnd || undefined,
      saleStart: saleStart || undefined,
      vat: keptVat(basics),
      voucherOnly,
    });
  };

  return (
    <form className="flex flex-col gap-5" noValidate onSubmit={submit}>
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
        checked={checked}
        fields={fields}
        idPrefix={id}
        onChange={setBasics}
        problems={problems}
        website={website}
      >
        <Field
          hint={limitsHint(limitsWrong)}
          id={`${id}-min`}
          label="Per order"
        >
          <div className="flex items-center gap-2">
            <CountInput
              ariaLabel="Fewest per order"
              id={`${id}-min`}
              invalid={limitsWrong}
              onBlur={() => setLimited(true)}
              onChange={setFewest}
              placeholder="1"
              value={fewest}
            />
            <span className="text-muted-foreground text-sm">to</span>
            <CountInput
              ariaLabel="Most per order"
              invalid={limitsWrong}
              onBlur={() => setLimited(true)}
              onChange={setMost}
              value={most}
            />
          </div>
        </Field>
      </BasicsFields>
      <Field
        hint={
          backwards ? (
            <Problem>It has to come off sale after it goes on sale.</Problem>
          ) : (
            `Optional, in ${zoneCity(fields.timezone)} time. Without them, it sells for as long as the event is published.`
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
            label="On sale from"
            onChange={setSaleStart}
            placeholder="From publishing"
            value={saleStart}
          />
          <DateTimeInput
            clearable
            defaultTime="23:59"
            earliest={saleStart}
            invalid={backwards}
            label="On sale until"
            onChange={setSaleEnd}
            placeholder="Until you unpublish"
            value={saleEnd}
          />
        </div>
      </Field>
      <div className="flex flex-col">
        <SwitchRow
          checked={paused}
          hint="Once published, buyers see it but can’t buy it, until you switch this off and update."
          label="Paused"
          onChange={setPaused}
        />
        <SwitchRow
          checked={voucherOnly}
          hint="Hidden from buyers without a voucher for it, like a speaker pass."
          label="Only with a voucher"
          onChange={setVoucherOnly}
        />
      </div>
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
        deleting={
          isNew
            ? undefined
            : {
                description: `Buyers can’t pick it any more once you publish.${namedNote(fields, ticket.id, main)}${ordersNote(published)}`,
                label: "Delete ticket",
                onDelete,
                title: `Delete ${name || "this ticket"}?`,
              }
        }
        submitLabel={isNew ? "Add ticket" : "Save"}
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
      <DialogContent className="sm:max-w-lg" showCloseButton={false}>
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
  /** Whether the event has been on sale, so orders may name the add-on. */
  published: boolean;
  onSave: (addon: Addon, offeredWith: string[]) => void;
  onDelete: () => void;
}

function AddonForm({
  website,
  fields,
  addon,
  isNew,
  published,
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
  const [checked, setChecked] = useState(false);
  const problems = basicsProblems(basics, fields, main);
  // Left empty, it's one per ticket.
  const most = perTicket ? readCount(perTicket) : 1;
  const tooMany = most === undefined || most > MAX_PER_TICKET;
  const name = textIn(addon.name, main);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (!basicsReady(problems) || most === undefined || tooMany) {
      focusFirstProblem(event.currentTarget as HTMLFormElement);
      return;
    }
    onSave(
      {
        ...addon,
        capacity: readCount(basics.capacity),
        description: basics.description,
        name: basics.name,
        perTicket: most,
        price: keptPrice(basics, fields),
        vat: keptVat(basics),
      },
      offeredWith
    );
  };

  return (
    <form className="flex flex-col gap-5" noValidate onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>{isNew ? "New add-on" : "Edit add-on"}</DialogTitle>
        <DialogDescription>
          Something buyers can add to a ticket, like a workshop or dinner seats.
        </DialogDescription>
      </DialogHeader>
      <BasicsFields
        basics={basics}
        capacityHint="How many to sell in all, across every ticket."
        capacityLabel="Quantity"
        checked={checked}
        fields={fields}
        idPrefix={id}
        onChange={setBasics}
        problems={problems}
        website={website}
      >
        <Field
          hint={
            tooMany ? (
              <Problem>From 1 to {MAX_PER_TICKET}.</Problem>
            ) : (
              "The most a buyer can add to one ticket: 2 lets them bring a guest."
            )
          }
          id={`${id}-per-ticket`}
          label="Most per ticket"
        >
          <CountInput
            id={`${id}-per-ticket`}
            invalid={tooMany}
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
        deleting={
          isNew
            ? undefined
            : {
                description: `No ticket offers it any more.${namedNote(fields, addon.id, main)}${ordersNote(published)}`,
                label: "Delete add-on",
                onDelete,
                title: `Delete ${name || "this add-on"}?`,
              }
        }
        submitLabel={isNew ? "Add add-on" : "Save"}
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
      <DialogContent className="sm:max-w-lg" showCloseButton={false}>
        <AddonForm key={props.addon.id} {...props} />
      </DialogContent>
    </Dialog>
  );
}
