import { cn } from "cn";
import { format, parseISO } from "date-fns";
import { CalendarIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";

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

const LOCALE_TAG =
  "bg-foreground/6 text-foreground/70 rounded-md px-1.5 py-0.5 text-xs font-medium uppercase";

/**
 * A text in each of the website's languages, the main one first: a line
 * each, tagged with its language. An empty one shows what the main
 * language says, which the website shows in its place.
 */
export function TranslatedText({
  id,
  locales,
  value,
  multiline = false,
  placeholder,
  disabled,
  autoFocus,
  onChange,
  onBlur,
}: {
  /** Given to the main language's field, for its label. */
  id?: string;
  locales: readonly string[];
  value: Texts;
  multiline?: boolean;
  placeholder?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  onChange: (value: Texts) => void;
  onBlur?: () => void;
}) {
  const [main = ""] = locales;
  return (
    <div className="flex flex-col gap-1.5">
      {locales.map((locale, index) => {
        const fallback = index > 0 ? value[main]?.trim() : undefined;
        const props = {
          "aria-label":
            index > 0 ? `${languageName(locale)} translation` : undefined,
          autoFocus: autoFocus && index === 0,
          disabled,
          id: index === 0 ? id : undefined,
          lang: locale,
          onBlur,
          placeholder: fallback || placeholder,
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
  disabled,
  onChange,
}: {
  id?: string;
  currency: TicketCurrency;
  value: string;
  invalid?: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <InputGroup>
      <InputGroupInput
        aria-invalid={invalid}
        autoComplete="off"
        disabled={disabled}
        id={id}
        inputMode={currency === "SATS" ? "numeric" : "decimal"}
        onChange={(event) => onChange(event.target.value)}
        placeholder={currency === "SATS" ? "21000" : "0.00"}
        value={value}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupText>{CURRENCY_UNITS[currency]}</InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  );
}

/** A whole number of things, or empty for no limit. */
export function CountInput({
  id,
  value,
  placeholder = "No limit",
  disabled,
  onChange,
  onBlur,
}: {
  id?: string;
  value: string;
  placeholder?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
  onBlur?: () => void;
}) {
  return (
    <Input
      autoComplete="off"
      className="tabular-nums"
      disabled={disabled}
      id={id}
      inputMode="numeric"
      onBlur={onBlur}
      onChange={(event) => onChange(event.target.value.replaceAll(/\D/gu, ""))}
      placeholder={placeholder}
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
  "border-input bg-card dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/30 flex h-9 min-w-0 grow items-center gap-2 rounded-lg border px-3 text-left text-sm transition-[border-color,box-shadow] outline-none focus-visible:ring-3 disabled:cursor-not-allowed disabled:opacity-50";

/**
 * A day and a time on the event's clock, as `YYYY-MM-DDTHH:mm`, or empty.
 * The day saves when picked, the time once focus leaves it.
 */
export function DateTimeInput({
  id,
  value,
  defaultTime,
  placeholder = "Pick a day",
  clearable = false,
  disabled,
  onChange,
}: {
  id?: string;
  value: string;
  /** The time a newly picked day starts at, as `HH:mm`. */
  defaultTime: string;
  placeholder?: string;
  clearable?: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState<string>();
  const [day = "", time = ""] = value.split("T");
  const date = day ? parseISO(day) : undefined;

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

  return (
    <div className="flex min-w-0 items-center gap-2">
      <Popover onOpenChange={setOpen} open={open}>
        <PopoverTrigger className={TRIGGER} disabled={disabled} id={id}>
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
            defaultMonth={date}
            mode="single"
            onSelect={pick}
            selected={date}
          />
        </PopoverContent>
      </Popover>
      <Input
        aria-label="Time"
        className="w-36 shrink-0"
        disabled={disabled || !day}
        onBlur={commitTime}
        onChange={(event) => setTyped(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            commitTime();
          }
        }}
        type="time"
        value={typed ?? time}
      />
      {clearable && value && !disabled && (
        <Button
          aria-label="Clear"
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
