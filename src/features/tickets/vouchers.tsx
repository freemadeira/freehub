import { CopyIcon, PlusIcon, SparklesIcon } from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { useId, useState } from "react";
import { toast } from "sonner";

import { copyText } from "@/components/copy";
import { Section } from "@/components/page-section";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { WebsiteConfig } from "@/config";
import { ItemFooter, PickList, toggled } from "@/features/tickets/item-dialogs";
import {
  EmptyList,
  ItemRow,
  SortableItems,
  UNFINISHED,
} from "@/features/tickets/item-list";
import {
  CountInput,
  DateTimeInput,
  Field,
  focusFirstProblem,
  PriceInput,
  Problem,
  RateInput,
  readCount,
} from "@/features/tickets/ticket-fields";
import {
  formatMoment,
  formatPrice,
  zoneCity,
} from "@/features/tickets/tickets-context";
import type { DiscountKind, EventFields, Voucher } from "@/lib/tickets";
import {
  cleanCode,
  codesBesides,
  DISCOUNT_KINDS,
  firstText,
  inOrder,
  isCode,
  MAX_CODES,
  newCodes,
  newVoucher,
  parsePrice,
  parseRate,
  vouchersFor,
  withoutVoucher,
  withVoucher,
} from "@/lib/tickets";

const DISCOUNT_LABELS: Record<DiscountKind, string> = {
  amount: "An amount off",
  free: "Free tickets",
  percent: "A percentage off",
};

/** What a voucher takes off, as its row says it: "Free", "50% off", "€20 off". */
function discountLabel(
  voucher: Pick<Voucher, "discount" | "value">,
  currency: EventFields["currency"]
): string {
  if (voucher.discount === "free") {
    return "Free";
  }
  if (voucher.discount === "percent") {
    return `${voucher.value}% off`;
  }
  return `${formatPrice(voucher.value, currency)} off`;
}

function voucherDetails(
  fields: EventFields,
  voucher: Voucher,
  locales: readonly string[]
): string[] {
  const tickets = fields.tickets.filter((ticket) =>
    voucher.tickets.includes(ticket.id)
  );
  const codes = voucher.codes.length;
  let forWhat: string[] = [];
  if (tickets.length > 1 && tickets.length === fields.tickets.length) {
    forWhat = ["For every ticket"];
  } else if (tickets.length > 0) {
    forWhat = [
      `For ${tickets.map((ticket) => firstText(ticket.name, locales) || "Untitled ticket").join(", ")}`,
    ];
  }
  return [
    ...(codes > 0 ? [`${codes} ${codes === 1 ? "code" : "codes"}`] : []),
    voucher.uses === 1 ? "1 ticket each" : `${voucher.uses} tickets each`,
    ...forWhat,
    ...(voucher.validUntil
      ? [`Until ${formatMoment(voucher.validUntil)}`]
      : []),
  ];
}

/** The codes as typed, a line or a comma apart, as they're kept: in capitals, each once. */
function readCodes(typed: string): string[] {
  return [
    ...new Set(
      typed
        .split(/[\n,;]/u)
        .map(cleanCode)
        .filter(Boolean)
    ),
  ];
}

/** What a list of codes is too long to show whole: the first few, then how many more. */
function someCodes(codes: string[]): string {
  const shown = codes.slice(0, 3).join(", ");
  return codes.length > 3 ? `${shown} and ${codes.length - 3} more` : shown;
}

function codesProblem(
  codes: string[],
  taken: ReadonlySet<string>
): string | undefined {
  const odd = codes.filter((code) => !isCode(code));
  if (odd.length > 0) {
    return `Not codes: ${someCodes(odd)}. Use letters, digits and hyphens, 4 to 32 of them.`;
  }
  const twice = codes.filter((code) => taken.has(code));
  if (twice.length > 0) {
    return `Already in another voucher: ${someCodes(twice)}.`;
  }
  if (taken.size + codes.length > MAX_CODES) {
    return taken.size > 0
      ? `An event gives out up to ${MAX_CODES} codes, and ${taken.size} are in its other vouchers.`
      : `An event gives out up to ${MAX_CODES} codes.`;
  }
  if (codes.length === 0) {
    return "Add codes, or make some.";
  }
  return undefined;
}

interface Draft {
  name: string;
  discount: DiscountKind;
  value: string;
  tickets: string[];
  uses: string;
  validUntil: string;
  codes: string;
}

function draftOf(voucher: Voucher): Draft {
  return {
    codes: voucher.codes.join("\n"),
    discount: voucher.discount,
    name: voucher.name,
    tickets: voucher.tickets,
    uses: String(voucher.uses),
    validUntil: voucher.validUntil ?? "",
    value: voucher.value,
  };
}

/** The discount's value as kept, if it can be read and takes something off. */
function keptValue(
  draft: Draft,
  currency: EventFields["currency"]
): string | undefined {
  if (draft.discount === "free") {
    return "";
  }
  const value =
    draft.discount === "percent"
      ? parseRate(draft.value)
      : parsePrice(currency, draft.value);
  return value !== undefined && Number(value) > 0 ? value : undefined;
}

/** What a voucher's row says stops the event being published, if anything. */
function rowProblem(
  voucher: Voucher,
  currency: EventFields["currency"]
): string | undefined {
  if (voucher.tickets.length === 0) {
    return "For no ticket";
  }
  if (voucher.codes.length === 0) {
    return "No codes";
  }
  return keptValue(draftOf(voucher), currency) === undefined
    ? "Discount to check"
    : undefined;
}

interface Problems {
  name?: string;
  value?: string;
  tickets?: string;
  uses?: string;
  codes?: string;
}

function voucherProblems(
  draft: Draft,
  fields: EventFields,
  taken: ReadonlySet<string>
): Problems {
  const uses = draft.uses ? readCount(draft.uses) : 1;
  let value: string | undefined;
  if (keptValue(draft, fields.currency) === undefined) {
    value =
      draft.discount === "percent"
        ? "Write a percentage above 0, up to 100, like 50."
        : `Write an amount to take off, like ${fields.currency === "SATS" ? "21000" : "20"}.`;
  }
  return {
    codes: codesProblem(readCodes(draft.codes), taken),
    name: draft.name.trim() ? undefined : "Name them, like Speakers.",
    tickets:
      draft.tickets.length === 0 ? "Pick at least one ticket." : undefined,
    uses: uses === undefined ? "At least 1." : undefined,
    value,
  };
}

/** The discount: what kind, and how much. */
function DiscountFields({
  idPrefix,
  fields,
  draft,
  problem,
  onChange,
}: {
  idPrefix: string;
  fields: EventFields;
  draft: Draft;
  problem?: string;
  onChange: (change: Partial<Draft>) => void;
}) {
  let amount: ReactNode;
  if (draft.discount === "percent") {
    amount = (
      <RateInput
        id={`${idPrefix}-value`}
        invalid={problem !== undefined}
        onChange={(value) => onChange({ value })}
        placeholder="50"
        value={draft.value}
      />
    );
  } else if (draft.discount === "amount") {
    amount = (
      <PriceInput
        currency={fields.currency}
        id={`${idPrefix}-value`}
        invalid={problem !== undefined}
        onChange={(value) => onChange({ value })}
        value={draft.value}
      />
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field id={`${idPrefix}-discount`} label="Discount">
        <Select
          items={DISCOUNT_KINDS.map((value) => ({
            label: DISCOUNT_LABELS[value],
            value,
          }))}
          onValueChange={(discount: DiscountKind | null) => {
            if (discount) {
              onChange({ discount, value: "" });
            }
          }}
          value={draft.discount}
        >
          <SelectTrigger className="w-full" id={`${idPrefix}-discount`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DISCOUNT_KINDS.map((value) => (
              <SelectItem key={value} value={value}>
                {DISCOUNT_LABELS[value]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      {amount && (
        <Field
          hint={problem && <Problem>{problem}</Problem>}
          id={`${idPrefix}-value`}
          label={draft.discount === "percent" ? "Percentage" : "Amount"}
        >
          {amount}
        </Field>
      )}
    </div>
  );
}

/** The codes, one a line, with a way to make more and to copy them all. */
function CodesField({
  idPrefix,
  draft,
  saved,
  published,
  taken,
  problem,
  onChange,
}: {
  idPrefix: string;
  draft: Draft;
  /** The codes as saved, which work once published. */
  saved: readonly string[];
  published: boolean;
  taken: ReadonlySet<string>;
  problem?: string;
  onChange: (codes: string) => void;
}) {
  const [wanted, setWanted] = useState("10");
  const codes = readCodes(draft.codes);
  const make = () => {
    const count = Math.min(
      readCount(wanted) ?? 1,
      Math.max(MAX_CODES - taken.size - codes.length, 0)
    );
    if (count === 0) {
      toast(
        `An event gives out up to ${MAX_CODES} codes, every voucher together.`
      );
      return;
    }
    const made = newCodes(count, new Set([...taken, ...codes]));
    onChange([...codes, ...made].join("\n"));
  };
  return (
    <div className="flex flex-col gap-2">
      <Field
        hint={
          problem ? (
            <Problem>{problem}</Problem>
          ) : (
            "One a line. Letters, digits and hyphens; capitals or not, they’re the same."
          )
        }
        id={`${idPrefix}-codes`}
        label={codes.length > 0 ? `Codes (${codes.length})` : "Codes"}
      >
        <Textarea
          aria-invalid={problem !== undefined}
          autoComplete="off"
          className="max-h-60 font-mono uppercase"
          id={`${idPrefix}-codes`}
          onChange={(event) => onChange(event.target.value)}
          placeholder="SPEAKER-2027"
          spellCheck={false}
          value={draft.codes}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-20">
          <CountInput
            ariaLabel="How many codes to make"
            onChange={setWanted}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                make();
              }
            }}
            placeholder="10"
            value={wanted}
          />
        </div>
        <Button onClick={make} size="sm" type="button" variant="outline">
          <SparklesIcon />
          Make codes
        </Button>
        {codes.length > 0 && (
          <Button
            className="ml-auto"
            onClick={async () => {
              if (await copyText(codes.join("\n"))) {
                const live =
                  published && codes.every((code) => saved.includes(code));
                toast.success(
                  codes.length === 1 ? "Code copied" : "Codes copied",
                  live
                    ? undefined
                    : {
                        description:
                          "They work once you save the vouchers and publish.",
                      }
                );
              }
            }}
            size="sm"
            type="button"
            variant="ghost"
          >
            <CopyIcon />
            Copy all
          </Button>
        )}
      </div>
    </div>
  );
}

interface VoucherFormProps {
  website: WebsiteConfig;
  fields: EventFields;
  voucher: Voucher;
  isNew: boolean;
  published: boolean;
  onSave: (voucher: Voucher) => void;
  onDelete: () => void;
}

function VoucherForm({
  website,
  fields,
  voucher,
  isNew,
  published,
  onSave,
  onDelete,
}: VoucherFormProps) {
  const id = useId();
  const [draft, setDraft] = useState(() => draftOf(voucher));
  const [checked, setChecked] = useState(false);
  const taken = codesBesides(fields, voucher.id);
  const problems = voucherProblems(draft, fields, taken);
  const shown = checked ? problems : {};
  const change = (next: Partial<Draft>) =>
    setDraft((current) => ({ ...current, ...next }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    const value = keptValue(draft, fields.currency);
    const uses = draft.uses ? readCount(draft.uses) : 1;
    if (Object.values(problems).some(Boolean) || !uses || value === undefined) {
      focusFirstProblem(event.currentTarget as HTMLFormElement);
      return;
    }
    onSave({
      ...voucher,
      codes: readCodes(draft.codes),
      discount: draft.discount,
      name: draft.name.trim(),
      tickets: draft.tickets,
      uses,
      validUntil: draft.validUntil || undefined,
      value,
    });
  };

  return (
    <form className="flex flex-col gap-5" noValidate onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>{isNew ? "New vouchers" : "Edit vouchers"}</DialogTitle>
        <DialogDescription>
          Codes that take something off tickets, given out together, like to
          speakers, sponsors or press.
        </DialogDescription>
      </DialogHeader>
      <Field
        hint={
          shown.name ? (
            <Problem>{shown.name}</Problem>
          ) : (
            "Only the team sees it."
          )
        }
        id={`${id}-name`}
        label="Name"
      >
        <Input
          aria-invalid={shown.name !== undefined}
          autoComplete="off"
          autoFocus
          id={`${id}-name`}
          onChange={(event) => change({ name: event.target.value })}
          placeholder="Speakers"
          value={draft.name}
        />
      </Field>
      <DiscountFields
        draft={draft}
        fields={fields}
        idPrefix={id}
        onChange={change}
        problem={shown.value}
      />
      <div className="flex flex-col gap-2">
        <PickList
          empty="No tickets yet. Add one under Tickets first."
          items={fields.tickets.map((ticket) => ({
            detail: ticket.voucherOnly
              ? "Only with a voucher"
              : formatPrice(ticket.price, fields.currency),
            id: ticket.id,
            name: firstText(ticket.name, website.locales) || "Untitled ticket",
          }))}
          label="For"
          onPick={(ticket, on) =>
            change({ tickets: toggled(draft.tickets, ticket, on) })
          }
          picked={draft.tickets}
        />
        {shown.tickets && (
          <div className="text-xs">
            <Problem>{shown.tickets}</Problem>
          </div>
        )}
      </div>
      <Field
        hint={
          shown.uses ? (
            <Problem>{shown.uses}</Problem>
          ) : (
            "How many tickets one code buys."
          )
        }
        id={`${id}-uses`}
        label="Tickets per code"
      >
        <CountInput
          id={`${id}-uses`}
          invalid={shown.uses !== undefined}
          onChange={(uses) => change({ uses })}
          placeholder="1"
          value={draft.uses}
        />
      </Field>
      <Field
        hint={`In ${zoneCity(fields.timezone)} time.`}
        id={`${id}-until`}
        label="Works until"
      >
        <DateTimeInput
          clearable
          defaultTime="23:59"
          id={`${id}-until`}
          label="Works until"
          onChange={(validUntil) => change({ validUntil })}
          placeholder="While on sale"
          value={draft.validUntil}
        />
      </Field>
      <CodesField
        draft={draft}
        idPrefix={id}
        onChange={(codes) => change({ codes })}
        problem={shown.codes}
        published={published}
        saved={voucher.codes}
        taken={taken}
      />
      <ItemFooter
        deleting={
          isNew
            ? undefined
            : {
                description: `Its codes stop working once you publish.${published ? " Tickets already bought with them stay valid." : ""}`,
                label: "Delete vouchers",
                onDelete,
                title: `Delete ${voucher.name.trim() || "these vouchers"}?`,
              }
        }
        submitLabel={isNew ? "Add vouchers" : "Save"}
      />
    </form>
  );
}

/** Voucher codes, in groups given out together, each with what it takes off. */
export function VouchersSection({
  website,
  fields,
  editable,
  published,
  onSave,
}: {
  website: WebsiteConfig;
  fields: EventFields;
  editable: boolean;
  /** Whether the event has ever been on sale. */
  published: boolean;
  onSave: (change: (fields: EventFields) => EventFields) => void;
}) {
  const { locales } = website;
  // Kept while the dialog closes, so it doesn't empty as it fades.
  const [editing, setEditing] = useState<{
    voucher: Voucher;
    isNew: boolean;
  }>();
  const [open, setOpen] = useState(false);

  const edit = (voucher: Voucher, isNew: boolean) => {
    setEditing({ isNew, voucher });
    setOpen(true);
  };

  return (
    <Section
      action={
        editable &&
        fields.tickets.length > 0 && (
          <Button
            onClick={() => edit(newVoucher(), true)}
            size="sm"
            variant="outline"
          >
            <PlusIcon />
            New vouchers
          </Button>
        )
      }
      title="Vouchers"
    >
      {fields.vouchers.length === 0 ? (
        <EmptyList>
          {editable
            ? `No vouchers yet. ${fields.tickets.length > 0 ? "Make" : "Once there’s a ticket, make"} codes for speakers, sponsors or press, free or for less.`
            : "No vouchers yet."}
        </EmptyList>
      ) : (
        <SortableItems
          editable={editable}
          group="vouchers"
          items={fields.vouchers}
          label={(voucher) => voucher.name || "untitled vouchers"}
          onMove={(ids) =>
            onSave((current) => ({
              ...current,
              vouchers: inOrder(current.vouchers, ids),
            }))
          }
          render={(voucher) => (
            <ItemRow
              aside={discountLabel(voucher, fields.currency)}
              details={voucherDetails(fields, voucher, locales)}
              name={voucher.name}
              onOpen={editable ? () => edit(voucher, false) : undefined}
              placeholder="Untitled vouchers"
              problem={rowProblem(voucher, fields.currency)}
            />
          )}
        />
      )}
      {fields.tickets
        .filter(
          (ticket) =>
            ticket.voucherOnly && vouchersFor(fields, ticket.id).length === 0
        )
        .map((ticket) => {
          const name = firstText(ticket.name, locales) || "Untitled ticket";
          return (
            <div
              className="bg-muted/60 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl px-3 py-2.5"
              key={ticket.id}
            >
              <p className={`grow text-sm ${UNFINISHED}`}>
                “{name}” is sold only with a voucher, and none is for it yet.
              </p>
              {editable && (
                <Button
                  onClick={() => edit(newVoucher([ticket.id], name), true)}
                  size="sm"
                  variant="outline"
                >
                  <PlusIcon />
                  Make vouchers for it
                </Button>
              )}
            </div>
          );
        })}
      {editing && (
        <Dialog onOpenChange={setOpen} open={open}>
          <DialogContent className="sm:max-w-lg" showCloseButton={false}>
            <VoucherForm
              fields={fields}
              isNew={editing.isNew}
              key={editing.voucher.id}
              onDelete={() => {
                setOpen(false);
                onSave((current) =>
                  withoutVoucher(current, editing.voucher.id)
                );
              }}
              onSave={(voucher) => {
                setOpen(false);
                onSave((current) => withVoucher(current, voucher));
              }}
              published={published}
              voucher={editing.voucher}
              website={website}
            />
          </DialogContent>
        </Dialog>
      )}
    </Section>
  );
}
