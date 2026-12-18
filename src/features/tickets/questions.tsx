import { PlusIcon, XIcon } from "lucide-react";
import type { FormEvent } from "react";
import { useId, useState } from "react";

import { IconButton } from "@/components/icon-button";
import { Section } from "@/components/page-section";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { WebsiteConfig } from "@/config";
import {
  ItemFooter,
  PickList,
  SwitchRow,
  toggled,
} from "@/features/tickets/item-dialogs";
import {
  EmptyList,
  ItemRow,
  SortableItems,
  translationNote,
} from "@/features/tickets/item-list";
import {
  Field,
  focusFirstProblem,
  Problem,
  TranslatedText,
} from "@/features/tickets/ticket-fields";
import { languageName } from "@/features/tickets/tickets-context";
import type {
  EventFields,
  Question,
  QuestionOption,
  QuestionType,
} from "@/lib/tickets";
import {
  firstText,
  inOrder,
  newOption,
  newQuestion,
  QUESTION_TYPES,
  textIn,
  withoutQuestion,
  withQuestion,
} from "@/lib/tickets";

const TYPE_LABELS: Record<QuestionType, string> = {
  choice: "One of a few answers",
  text: "Words they type",
  "yes-no": "Yes or no",
};

/** A question's kind, as its row says it. */
const TYPE_NAMES: Record<QuestionType, string> = {
  choice: "Choice",
  text: "Text",
  "yes-no": "Yes or no",
};

/** The tickets and add-ons a question is asked for, in the event's order, as short as reads clearly. */
function askedFor(
  fields: EventFields,
  question: Question,
  locales: readonly string[]
): string[] {
  const asked = (id: string) => question.items.includes(id);
  if (
    fields.tickets.length > 1 &&
    fields.tickets.every((ticket) => asked(ticket.id))
  ) {
    const addons = fields.addons.filter((addon) => asked(addon.id));
    if (addons.length === 0) {
      return ["For every ticket"];
    }
    if (addons.length === fields.addons.length && addons.length > 1) {
      return ["For every ticket and add-on"];
    }
  }
  const items = [
    ...fields.tickets.map((ticket) => ({
      id: ticket.id,
      name: firstText(ticket.name, locales) || "Untitled ticket",
    })),
    ...fields.addons.map((addon) => ({
      id: addon.id,
      name: firstText(addon.name, locales) || "Untitled add-on",
    })),
  ].filter((item) => asked(item.id));
  return items.length > 0
    ? [`For ${items.map((item) => item.name).join(", ")}`]
    : [];
}

function questionDetails(
  fields: EventFields,
  question: Question,
  locales: readonly string[]
): string[] {
  const kind =
    question.type === "choice"
      ? `Choice of ${question.options.length}`
      : TYPE_NAMES[question.type];
  return [
    kind,
    question.required ? "Required" : "Optional",
    ...askedFor(fields, question, locales),
  ];
}

/** Whether an answer has anything written in it, in any language. */
function isWritten(option: QuestionOption): boolean {
  return Object.values(option.label).some((text) => text.trim());
}

interface Problems {
  label?: string;
  options?: string;
  items?: string;
}

/** What a question's row says stops the event being published, if anything. */
function rowProblem(question: Question, main: string): string | undefined {
  if (question.items.length === 0) {
    return "Not asked for anything";
  }
  if (question.type !== "choice") {
    return undefined;
  }
  return question.options.length < 2 ||
    question.options.some((option) => !textIn(option.label, main))
    ? "Answers to finish"
    : undefined;
}

function questionProblems(
  question: Pick<Question, "label" | "type" | "options" | "items">,
  main: string
): Problems {
  const language = languageName(main);
  // Answers left empty are dropped on saving, so they're no problem.
  const written = question.options.filter(isWritten);
  let options: string | undefined;
  if (question.type === "choice" && written.length < 2) {
    options = "Add at least two answers.";
  } else if (
    question.type === "choice" &&
    written.some((option) => !textIn(option.label, main))
  ) {
    options = `Write every answer in ${language}.`;
  }
  return {
    items:
      question.items.length === 0
        ? "Pick at least one ticket or add-on."
        : undefined,
    label: textIn(question.label, main)
      ? undefined
      : `Write it in ${language}.`,
    options,
  };
}

/** A choice's answers: each in every language, taken out with its button, and more added. */
function AnswersField({
  website,
  options,
  problem,
  onChange,
}: {
  website: WebsiteConfig;
  options: QuestionOption[];
  problem?: string;
  onChange: (options: QuestionOption[]) => void;
}) {
  const id = useId();
  const [main = ""] = website.locales;
  // Only an answer just added takes focus, not those there already.
  const [added, setAdded] = useState<string>();
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`${id}-0`}>Answers</Label>
      {options.map((option, index) => (
        <div className="flex items-start gap-1" key={option.id}>
          <div className="min-w-0 grow">
            <TranslatedText
              autoFocus={option.id === added}
              id={`${id}-${index}`}
              invalid={problem !== undefined && !textIn(option.label, main)}
              label={`Answer ${index + 1}`}
              locales={website.locales}
              onChange={(label) =>
                onChange(
                  options.map((each) =>
                    each.id === option.id ? { ...each, label } : each
                  )
                )
              }
              placeholder={`Answer ${index + 1}`}
              value={option.label}
            />
          </div>
          <IconButton
            label={`Remove answer ${index + 1}`}
            onClick={() =>
              onChange(options.filter((each) => each.id !== option.id))
            }
          >
            <XIcon />
          </IconButton>
        </div>
      ))}
      <Button
        className="self-start"
        onClick={() => {
          const option = newOption();
          setAdded(option.id);
          onChange([...options, option]);
        }}
        size="sm"
        type="button"
        variant="outline"
      >
        <PlusIcon />
        Add an answer
      </Button>
      {problem && (
        <div className="text-xs">
          <Problem>{problem}</Problem>
        </div>
      )}
    </div>
  );
}

interface QuestionFormProps {
  website: WebsiteConfig;
  fields: EventFields;
  question: Question;
  isNew: boolean;
  published: boolean;
  onSave: (question: Question) => void;
  onDelete: () => void;
}

function QuestionForm({
  website,
  fields,
  question,
  isNew,
  published,
  onSave,
  onDelete,
}: QuestionFormProps) {
  const id = useId();
  const [main = ""] = website.locales;
  const [draft, setDraft] = useState(question);
  const [checked, setChecked] = useState(false);
  const problems = questionProblems(draft, main);
  const shown = checked ? problems : {};
  const name = textIn(question.label, main);

  const change = (next: Partial<Question>) =>
    setDraft((current) => ({ ...current, ...next }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (problems.label || problems.options || problems.items) {
      focusFirstProblem(event.currentTarget as HTMLFormElement);
      return;
    }
    onSave({
      ...draft,
      // Only a choice keeps its answers; one with none written goes.
      options: draft.type === "choice" ? draft.options.filter(isWritten) : [],
    });
  };

  return (
    <form className="flex flex-col gap-5" noValidate onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>{isNew ? "New question" : "Edit question"}</DialogTitle>
        <DialogDescription>
          Asked at checkout for each ticket or add-on it’s for, like a t-shirt
          size or what someone eats.
        </DialogDescription>
      </DialogHeader>
      <Field
        hint={shown.label && <Problem>{shown.label}</Problem>}
        id={`${id}-label`}
        label="Question"
      >
        <TranslatedText
          autoFocus
          id={`${id}-label`}
          invalid={shown.label !== undefined}
          locales={website.locales}
          onChange={(label) => change({ label })}
          value={draft.label}
        />
      </Field>
      <Field id={`${id}-type`} label="Kind of answer">
        <Select
          items={QUESTION_TYPES.map((value) => ({
            label: TYPE_LABELS[value],
            value,
          }))}
          onValueChange={(type: QuestionType | null) => {
            if (type) {
              change({
                options:
                  type === "choice" && draft.options.length === 0
                    ? [newOption(), newOption()]
                    : draft.options,
                type,
              });
            }
          }}
          value={draft.type}
        >
          <SelectTrigger className="w-full" id={`${id}-type`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {QUESTION_TYPES.map((value) => (
              <SelectItem key={value} value={value}>
                {TYPE_LABELS[value]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      {draft.type === "choice" && (
        <AnswersField
          onChange={(options) => change({ options })}
          options={draft.options}
          problem={shown.options}
          website={website}
        />
      )}
      <SwitchRow
        checked={draft.required}
        hint="Buyers can’t check out without answering it."
        label="Required"
        onChange={(required) => change({ required })}
      />
      <div className="flex flex-col gap-2">
        <PickList
          empty="No tickets or add-ons yet."
          items={[
            ...fields.tickets.map((ticket) => ({
              detail: "Ticket",
              id: ticket.id,
              name:
                firstText(ticket.name, website.locales) || "Untitled ticket",
            })),
            ...fields.addons.map((addon) => ({
              detail: "Add-on",
              id: addon.id,
              name: firstText(addon.name, website.locales) || "Untitled add-on",
            })),
          ]}
          label="Asked for"
          onPick={(item, on) =>
            change({ items: toggled(draft.items, item, on) })
          }
          picked={draft.items}
        />
        {shown.items && (
          <div className="text-xs">
            <Problem>{shown.items}</Problem>
          </div>
        )}
      </div>
      <ItemFooter
        deleting={
          isNew
            ? undefined
            : {
                description: `Checkout stops asking it once you publish.${published ? " Answers buyers already gave stay with the website." : ""}`,
                label: "Delete question",
                onDelete,
                title: `Delete ${name ? `“${name}”` : "this question"}?`,
              }
        }
        submitLabel={isNew ? "Add question" : "Save"}
      />
    </form>
  );
}

/** What checkout asks besides a name and an email, in the order it asks. */
export function QuestionsSection({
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
  const [main = ""] = locales;
  // Kept while the dialog closes, so it doesn't empty as it fades.
  const [editing, setEditing] = useState<{
    question: Question;
    isNew: boolean;
  }>();
  const [open, setOpen] = useState(false);

  const edit = (question: Question, isNew: boolean) => {
    setEditing({ isNew, question });
    setOpen(true);
  };

  return (
    <Section
      action={
        editable &&
        fields.tickets.length > 0 && (
          <Button
            onClick={() => edit(newQuestion(fields), true)}
            size="sm"
            variant="outline"
          >
            <PlusIcon />
            New question
          </Button>
        )
      }
      title="Questions"
    >
      <p className="text-muted-foreground -mt-2 text-sm">
        Checkout always asks a name and an email for each ticket.
        {fields.questions.length > 0 && " It asks these after, in this order."}
      </p>
      {fields.questions.length === 0 ? (
        <EmptyList>
          {editable
            ? `No questions yet. ${fields.tickets.length > 0 ? "Ask" : "Once there’s a ticket, ask"} what you need to know, like t-shirt sizes or what people eat at dinner.`
            : "No questions yet."}
        </EmptyList>
      ) : (
        <SortableItems
          editable={editable}
          group="questions"
          items={fields.questions}
          label={(question) =>
            firstText(question.label, locales) || "untitled question"
          }
          onMove={(ids) =>
            onSave((current) => ({
              ...current,
              questions: inOrder(current.questions, ids),
            }))
          }
          render={(question) => (
            <ItemRow
              details={questionDetails(fields, question, locales)}
              name={firstText(question.label, locales)}
              onOpen={editable ? () => edit(question, false) : undefined}
              placeholder="Untitled question"
              problem={rowProblem(question, main)}
              translation={translationNote(
                question.label,
                question.type === "choice"
                  ? [
                      {
                        name: "Answers",
                        texts: question.options.map((option) => option.label),
                      },
                    ]
                  : [],
                locales
              )}
            />
          )}
        />
      )}
      {editing && (
        <Dialog onOpenChange={setOpen} open={open}>
          <DialogContent className="sm:max-w-lg" showCloseButton={false}>
            <QuestionForm
              fields={fields}
              isNew={editing.isNew}
              key={editing.question.id}
              onDelete={() => {
                setOpen(false);
                onSave((current) =>
                  withoutQuestion(current, editing.question.id)
                );
              }}
              onSave={(question) => {
                setOpen(false);
                onSave((current) => withQuestion(current, question));
              }}
              published={published}
              question={editing.question}
              website={website}
            />
          </DialogContent>
        </Dialog>
      )}
    </Section>
  );
}
