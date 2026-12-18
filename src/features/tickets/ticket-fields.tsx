import { cn } from "cn";
import { format, parseISO } from "date-fns";
import { CalendarIcon, XIcon } from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";
import { useEffect, useEffectEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  CURRENCY_UNITS,
  languageName,
} from "@/features/tickets/tickets-context";
import type { TicketCurrency, Texts } from "@/lib/tickets";
import { withText } from "@/lib/tickets";

/** Takes focus to the first field a form marks wrong, once its problems show, so they're seen in a long dialog. */
export function focusFirstProblem(form: HTMLFormElement) {
  requestAnimationFrame(() => {
    form.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  });
}

/** A label above what it names, with a hint below it. */
export function Field({
  id,
  label,
  hint,
  className,
  children,
}: {
  id?: string;
  label: string;
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-2", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <div className="text-muted-foreground text-xs">{hint}</div>}
    </div>
  );
}

/** A hint that says what's wrong. */
export function Problem({ children }: { children: ReactNode }) {
  return <span className="text-destructive">{children}</span>;
}

const LOCALE_TAG =
  "bg-foreground/6 text-foreground/70 rounded-md px-1.5 py-0.5 text-xs font-medium uppercase";

/**
 * A text in each of the website's languages, the main one first: a line
 * each, tagged with its language. An empty one says the website shows the
 * main language's text in its place.
 */
export function TranslatedText({
  id,
  locales,
  shown = locales,
  value,
  multiline = false,
  placeholder,
  readOnly,
  autoFocus,
  label,
  invalid = false,
  onChange,
  onBlur,
}: {
  /** Given to the first field shown, for its label. */
  id?: string;
  /** What it's called, for the fields a label doesn't name, as "Answer 2 in Portuguese". */
  label?: string;
  /** Whether the main language's text is wrong, as when it's missing. */
  invalid?: boolean;
  /** The website's languages, the main one first. */
  locales: readonly string[];
  /** The languages to show a field for, if not every one. */
  shown?: readonly string[];
  value: Texts;
  multiline?: boolean;
  placeholder?: string;
  readOnly?: boolean;
  autoFocus?: boolean;
  onChange: (value: Texts) => void;
  onBlur?: () => void;
}) {
  const [main = ""] = locales;
  return (
    <div className="flex flex-col gap-1.5">
      {shown.map((locale, index) => {
        const translation = locale !== main;
        const fallback = translation && Boolean(value[main]?.trim());
        let name: string | undefined;
        if (translation) {
          name = label
            ? `${label} in ${languageName(locale)}`
            : `${languageName(locale)} translation`;
        } else if (!(id && index === 0)) {
          name = label;
        }
        const props = {
          "aria-invalid": (!translation && invalid) || undefined,
          "aria-label": name,
          autoFocus: autoFocus && index === 0,
          id: index === 0 ? id : undefined,
          lang: locale,
          onBlur,
          placeholder: fallback
            ? `Not translated: buyers see the ${languageName(main)}`
            : placeholder,
          readOnly,
          value: value[locale] ?? "",
        };
        const tag = (
          <span className={LOCALE_TAG} title={languageName(locale)}>
            {locale}
          </span>
        );
        return multiline ? (
          <InputGroup key={locale}>
            <InputGroupTextarea
              {...props}
              className="min-h-10"
              onChange={(event) =>
                onChange(withText(value, locale, event.target.value))
              }
            />
            <InputGroupAddon align="block-start" className="pb-0">
              {tag}
            </InputGroupAddon>
          </InputGroup>
        ) : (
          <InputGroup key={locale}>
            <InputGroupAddon>{tag}</InputGroupAddon>
            <InputGroupInput
              {...props}
              autoComplete="off"
              onChange={(event) =>
                onChange(withText(value, locale, event.target.value))
              }
            />
          </InputGroup>
        );
      })}
    </div>
  );
}

/** An amount, with what it's in beside it. */
export function PriceInput({
  id,
  currency,
  value,
  invalid,
  onChange,
  onBlur,
}: {
  id?: string;
  currency: TicketCurrency;
  value: string;
  invalid?: boolean;
  onChange: (value: string) => void;
  onBlur?: () => void;
}) {
  return (
    <InputGroup>
      <InputGroupInput
        aria-invalid={invalid}
        autoComplete="off"
        className="tabular-nums"
        id={id}
        inputMode={currency === "SATS" ? "numeric" : "decimal"}
        onBlur={onBlur}
        onChange={(event) => onChange(event.target.value)}
        value={value}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupText>{CURRENCY_UNITS[currency]}</InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  );
}

/** A percentage, like a VAT rate, with a % sign beside it. */
export function RateInput({
  id,
  value,
  placeholder,
  invalid,
  readOnly,
  onChange,
  onBlur,
}: {
  id?: string;
  value: string;
  placeholder?: string;
  invalid?: boolean;
  readOnly?: boolean;
  onChange: (value: string) => void;
  onBlur?: () => void;
}) {
  return (
    <InputGroup>
      <InputGroupInput
        aria-invalid={invalid}
        autoComplete="off"
        className="tabular-nums"
        id={id}
        inputMode="decimal"
        onBlur={onBlur}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        readOnly={readOnly}
        value={value}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupText>%</InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  );
}

/** A whole number of things, or empty for no limit. */
export function CountInput({
  id,
  ariaLabel,
  value,
  placeholder = "No limit",
  readOnly,
  invalid,
  onChange,
  onBlur,
  onKeyDown,
}: {
  id?: string;
  /** Its name, when no label names it. */
  ariaLabel?: string;
  value: string;
  placeholder?: string;
  readOnly?: boolean;
  invalid?: boolean;
  onChange: (value: string) => void;
  onBlur?: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    <Input
      aria-invalid={invalid}
      aria-label={ariaLabel}
      autoComplete="off"
      className="tabular-nums"
      id={id}
      inputMode="numeric"
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      onChange={(event) => onChange(event.target.value.replaceAll(/\D/gu, ""))}
      placeholder={placeholder}
      readOnly={readOnly}
      value={value}
    />
  );
}

/** A count as typed, or none when empty or zero. */
export function readCount(value: string): number | undefined {
  const count = Number(value);
  return value && Number.isSafeInteger(count) && count > 0 ? count : undefined;
}

const TRIGGER =
  "border-input bg-card dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/30 aria-invalid:border-destructive aria-invalid:ring-destructive/20 flex h-9 min-w-0 grow items-center gap-2 rounded-lg border px-3 text-left text-sm transition-[border-color,box-shadow] outline-none focus-visible:ring-3 aria-invalid:ring-3 disabled:cursor-not-allowed disabled:opacity-50";

/**
 * A day and a time on the event's clock, as `YYYY-MM-DDTHH:mm`, or empty.
 * The day saves when picked, the time once focus leaves it or the field goes.
 */
export function DateTimeInput({
  id,
  label,
  value,
  defaultTime,
  earliest,
  invalid,
  placeholder = "Pick a day",
  clearable = false,
  disabled,
  onChange,
}: {
  id?: string;
  /** What it's for, like "Starts": named on its time and clear button too. */
  label: string;
  value: string;
  /** The time a newly picked day starts at, as `HH:mm`. */
  defaultTime: string;
  /** The first day that can be picked, as `YYYY-MM-DD…`, which the calendar opens on when nothing's picked. */
  earliest?: string;
  invalid?: boolean;
  placeholder?: string;
  clearable?: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState<string>();
  const [day = "", time = ""] = value.split("T");
  const date = day ? parseISO(day) : undefined;
  const [earliestDay = ""] = (earliest ?? "").split("T");
  const first = earliestDay ? parseISO(earliestDay) : undefined;

  const pick = (picked?: Date) => {
    setOpen(false);
    if (picked) {
      onChange(`${format(picked, "yyyy-MM-dd")}T${time || defaultTime}`);
    }
  };

  const commitTime = () => {
    if (typed !== undefined && day && typed && typed !== time) {
      onChange(`${day}T${typed}`);
    }
    setTyped(undefined);
  };

  // A time typed and not committed yet saves when the field goes, too.
  const flush = useEffectEvent(commitTime);
  useEffect(() => () => flush(), []);

  return (
    <div className="flex min-w-0 items-center gap-2">
      <Popover onOpenChange={setOpen} open={open}>
        <PopoverTrigger
          aria-invalid={invalid}
          aria-label={id ? undefined : label}
          className={TRIGGER}
          disabled={disabled}
          id={id}
        >
          <CalendarIcon className="text-muted-foreground size-4 shrink-0" />
          {date ? (
            <span className="truncate">{format(date, "EEE, MMM d, yyyy")}</span>
          ) : (
            <span className="text-muted-foreground truncate">
              {placeholder}
            </span>
          )}
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-2">
          <Calendar
            defaultMonth={date ?? first}
            disabled={first ? { before: first } : undefined}
            mode="single"
            onSelect={pick}
            selected={date}
          />
        </PopoverContent>
      </Popover>
      <Input
        aria-invalid={invalid}
        aria-label={`${label} time`}
        className="w-36 shrink-0"
        disabled={disabled || !day}
        onBlur={commitTime}
        onChange={(event) => setTyped(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            commitTime();
          }
        }}
        title={day ? undefined : "Pick a day first"}
        type="time"
        value={typed ?? time}
      />
      {clearable && value && !disabled && (
        <Button
          aria-label={`Clear ${label.toLowerCase()}`}
          onClick={() => onChange("")}
          size="icon-sm"
          variant="ghost"
        >
          <XIcon />
        </Button>
      )}
    </div>
  );
}
