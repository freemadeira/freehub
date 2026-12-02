import type { Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { NodeSelection, Plugin, Selection } from "@tiptap/pm/state";
import type { ReactNodeViewProps } from "@tiptap/react";
import { NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { cn } from "cn";
import {
  ImageIcon,
  ImagePlusIcon,
  ImageUpIcon,
  RotateCwIcon,
  Trash2Icon,
  Undo2Icon,
} from "lucide-react";
import type { DragEvent, KeyboardEvent, Ref, RefObject } from "react";
import { useEffect, useId, useImperativeHandle, useRef, useState } from "react";

import { IconButton } from "@/components/icon-button";
import { ArticleImage } from "@/components/markdown-editor/article";
import type { BlockCommand } from "@/components/markdown-editor/blocks";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import type { WebsiteConfig } from "@/config";
import {
  cancelImageUpload,
  hasImageUpload,
  markAsked,
  retryImageUpload,
  startImageUpload,
  useImageUpload,
} from "@/features/blog/image-uploads";
import { MAX_IMAGE_BYTES } from "@/lib/blog-actions";
import { newId } from "@/lib/model";

/** Where an article's pictures go. */
export interface ImageOptions {
  /** The website the pictures are published on. */
  website: Pick<WebsiteConfig, "media"> | null;
}

const ACCEPT = "image/*";

function imageFiles(data: DataTransfer | null): File[] {
  return [...(data?.files ?? [])].filter((file) =>
    file.type.startsWith("image/")
  );
}

function isImage(
  node: ProseMirrorNode | null | undefined
): node is ProseMirrorNode {
  return node?.type.name === ArticleImage.name;
}

/** A picture with no address and no upload going: a place waiting for one. */
function isEmpty(node: ProseMirrorNode): boolean {
  return !node.attrs.src && !hasImageUpload(node.attrs.upload);
}

/** Each picture in the text still uploading, by its upload's id. */
function uploadsIn(doc: ProseMirrorNode): Set<string> {
  const ids = new Set<string>();
  doc.descendants((node) => {
    const id = node.attrs.upload;
    if (isImage(node) && typeof id === "string") {
      ids.add(id);
    }
  });
  return ids;
}

/** Where the picture showing this upload, or waiting for it, is in the text. */
function findUpload(doc: ProseMirrorNode, id: string): number | undefined {
  let found: number | undefined;
  doc.descendants((node, pos) => {
    if (found === undefined && isImage(node) && node.attrs.upload === id) {
      found = pos;
    }
  });
  return found;
}

/**
 * The uploaded picture takes its address in the text, wherever it was moved
 * meanwhile, and its editor saves it, as it does any change that isn't a
 * teammate's.
 */
function finish(editor: Editor, id: string, url: string) {
  if (editor.isDestroyed) {
    return;
  }
  const { tr } = editor.state;
  editor.state.doc.descendants((node, pos) => {
    if (isImage(node) && node.attrs.upload === id) {
      tr.setNodeMarkup(pos, undefined, {
        ...node.attrs,
        previous: null,
        src: url,
        upload: null,
      });
    }
  });
  if (tr.docChanged) {
    // Not undoable: undoing would leave a picture without an upload.
    editor.view.dispatch(tr.setMeta("addToHistory", false));
  }
}

/** Starts publishing a picture whose place in the text names it by the id returned. */
function startUpload(
  editor: Editor,
  file: File,
  website: Pick<WebsiteConfig, "media">,
  ask: boolean
): string {
  return startImageUpload(file, website, { ask }, (image, id) =>
    finish(editor, id, image.url)
  );
}

/**
 * Puts the pictures in the text, at `at` or the selection, and starts
 * publishing them. Each shows its progress in its place, and the first asks
 * for its alt text.
 */
export function insertImages(
  editor: Editor,
  files: File[],
  { website }: ImageOptions,
  at?: number
): void {
  if (!website || files.length === 0) {
    return;
  }
  const nodes = files.map((file, index) => ({
    attrs: { upload: startUpload(editor, file, website, index === 0) },
    type: ArticleImage.name,
  }));
  const chain = editor.chain().focus();
  (at === undefined
    ? chain.insertContent(nodes)
    : chain.insertContentAt(at, nodes)
  ).run();
}

/**
 * Puts the pictures in the picture at `pos`: the first takes its place,
 * keeping its caption and asking for its alt text again, and the others
 * follow it. One that was up comes back if the new one isn't kept. Until
 * the new one is up, the place isn't written: the draft leaves the picture
 * out meanwhile, and a teammate's edit shown meanwhile keeps the place
 * rather than stopping its upload.
 */
function putImages(
  editor: Editor,
  pos: number,
  files: File[],
  { website }: ImageOptions
): void {
  if (editor.isDestroyed) {
    return;
  }
  const { state } = editor;
  const node = state.doc.nodeAt(pos);
  const [first, ...rest] = files;
  if (
    !(website && first && isImage(node)) ||
    hasImageUpload(node.attrs.upload)
  ) {
    return;
  }
  const tr = state.tr.setNodeMarkup(pos, undefined, {
    ...node.attrs,
    previous: node.attrs.src ?? node.attrs.previous ?? null,
    src: null,
    upload: startUpload(editor, first, website, true),
  });
  if (rest.length > 0) {
    tr.insert(
      pos + node.nodeSize,
      rest.map((file) =>
        node.type.create({ upload: startUpload(editor, file, website, false) })
      )
    );
  }
  editor.view.dispatch(tr);
}

/** Opens the device's picker for pictures; resolves with none if it's closed. */
function pickImages(multiple: boolean): Promise<File[]> {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ACCEPT;
  input.multiple = multiple;
  // oxlint-disable-next-line promise/avoid-new -- the file picker only tells what was picked through events
  return new Promise((resolve) => {
    input.addEventListener("change", () => resolve([...(input.files ?? [])]), {
      once: true,
    });
    input.addEventListener("cancel", () => resolve([]), { once: true });
    input.click();
  });
}

/** Fills the place waiting for this id with what's picked, wherever it is by then. */
async function pickInto(editor: Editor, id: string, options: ImageOptions) {
  const files = await pickImages(true);
  if (editor.isDestroyed) {
    return;
  }
  const pos = findUpload(editor.state.doc, id);
  if (pos === undefined) {
    // No place could be made where the "/" was: what's picked goes in anyway.
    insertImages(editor, files, options);
  } else {
    putImages(editor, pos, files, options);
  }
}

/**
 * The "/" menu's "Image": an empty picture where the "/" was, with the
 * device's picker open to fill it. Closing the picker leaves it there to
 * choose again or drop a picture on.
 */
export function imageCommand(options: ImageOptions): BlockCommand {
  return {
    icon: ImageIcon,
    id: "image",
    keywords: ["image", "picture", "photo", "upload", "img"],
    label: "Image",
    run: (chain, editor) => {
      // An id no upload has: it only names the place, to find it once
      // something's picked.
      const id = newId();
      // Opened now, while the key press or click still lets the page open it.
      pickInto(editor, id, options);
      return chain
        .insertContent({ attrs: { upload: id }, type: ArticleImage.name })
        .command(({ tr }) => {
          // Selected, so it's clearly the one being filled, and Backspace takes it out.
          const pos = findUpload(tr.doc, id);
          if (pos !== undefined) {
            tr.setSelection(NodeSelection.create(tr.doc, pos));
          }
          return true;
        });
    },
  };
}

/** On to a line at `end`, after a picture: the empty one already there, or a new one. */
function newLineAt(editor: Editor, end: number) {
  const next = editor.state.doc.resolve(end).nodeAfter;
  const blank = next?.type.name === "paragraph" && next.content.size === 0;
  const chain = editor.chain().focus();
  (blank ? chain : chain.insertContentAt(end, { type: "paragraph" }))
    .setTextSelection(end + 1)
    .scrollIntoView()
    .run();
}

/** On to what follows a picture ending at `end`, or a new line when nothing does. */
function moveTo(editor: Editor, end: number) {
  if (!editor.state.doc.resolve(end).nodeAfter) {
    newLineAt(editor, end);
    return;
  }
  editor
    .chain()
    .focus()
    .command(({ tr }) => {
      tr.setSelection(Selection.near(tr.doc.resolve(end), 1));
      return true;
    })
    .scrollIntoView()
    .run();
}

const CORNER =
  "transition-opacity duration-150 group-hover/image:opacity-100 focus-visible:opacity-100 focus-within:opacity-100 data-popup-open:opacity-100 pointer-coarse:opacity-100";

const ALT_BUTTON =
  "absolute top-2 left-2 rounded-md px-1.5 py-0.5 text-xs font-semibold tracking-wide shadow-surface backdrop-blur-md transition-[opacity,background-color] duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

interface AltTextHandle {
  /** Asks for the alt text, as for a picture just added. */
  ask: () => void;
}

/** The picture's alt text, asked for when it's added and edited from the corner. */
function AltText({
  alt,
  shown,
  after,
  onChange,
  ref,
}: {
  alt: string;
  /** Always shown, like while the picture is selected. */
  shown: boolean;
  /** What to write once it's done: the caption. */
  after: RefObject<HTMLElement | null>;
  onChange: (alt: string) => void;
  ref: Ref<AltTextHandle>;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(alt);
  // Closed with Enter or Done, rather than by leaving it.
  const finished = useRef(false);
  useImperativeHandle(
    ref,
    () => ({
      ask: () => {
        setDraft(alt);
        setOpen(true);
      },
    }),
    [alt]
  );
  const commit = () => {
    const next = draft.replaceAll(/\s+/gu, " ").trim();
    if (next !== alt) {
      onChange(next);
    }
  };
  const done = () => {
    commit();
    finished.current = true;
    setOpen(false);
  };
  return (
    <Popover
      onOpenChange={(next) => {
        if (next) {
          setDraft(alt);
        } else {
          commit();
        }
        setOpen(next);
      }}
      open={open}
    >
      <PopoverTrigger
        aria-label={alt ? `Alt text: ${alt}` : "Add alt text"}
        className={cn(
          ALT_BUTTON,
          alt
            ? cn(
                "bg-background/80 text-foreground",
                CORNER,
                !shown && "opacity-0"
              )
            : "bg-amber-300/90 text-amber-950"
        )}
      >
        {alt ? "ALT" : "+ ALT"}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="flex w-80 flex-col gap-2"
        finalFocus={() => {
          const onward = finished.current;
          finished.current = false;
          return (onward && after.current) || true;
        }}
      >
        <Label htmlFor={id}>Alt text</Label>
        <Textarea
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- opened to type it
          autoFocus
          id={id}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event: KeyboardEvent<HTMLTextAreaElement>) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              done();
            }
          }}
          placeholder="A fishing boat in Câmara de Lobos harbour at dusk"
          value={draft}
        />
        <p className="text-muted-foreground text-xs">
          Say what the picture shows, for people who can’t see it and for search
          engines.
        </p>
        <Button className="self-end" onClick={done} size="sm">
          Done
        </Button>
      </PopoverContent>
    </Popover>
  );
}

/** Replacing and removing the picture, from its other corner. */
function ImageActions({
  shown,
  up,
  uploading,
  replacing,
  onReplace,
  onCancel,
  onRemove,
}: {
  /** Always shown, like while the picture is selected. */
  shown: boolean;
  /** It has a picture, to replace. */
  up: boolean;
  uploading: boolean;
  /** It's replacing a picture, which canceling brings back. */
  replacing: boolean;
  onReplace: () => void;
  onCancel: () => void;
  onRemove: () => void;
}) {
  return (
    <div
      className={cn(
        "absolute top-2 right-2 flex gap-1",
        CORNER,
        !shown && "opacity-0"
      )}
    >
      {up && !uploading && (
        <Button onClick={onReplace} size="xs" variant="outline">
          <ImageUpIcon />
          Replace
        </Button>
      )}
      {uploading && replacing && (
        <Button onClick={onCancel} size="xs" variant="outline">
          <Undo2Icon />
          Cancel
        </Button>
      )}
      <IconButton
        label="Remove picture"
        onClick={onRemove}
        size="icon-xs"
        variant="outline"
      >
        <Trash2Icon />
      </IconButton>
    </div>
  );
}

/** How far a picture got on its way to the media server, or why it stopped. */
function UploadState({
  progress,
  error,
  replacing,
  onRetry,
  onRemove,
}: {
  progress: number;
  error?: string;
  /** It replaces a picture that's up, which removing it brings back. */
  replacing: boolean;
  onRetry: () => void;
  onRemove: () => void;
}) {
  if (error) {
    return (
      <div className="bg-background/85 absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-lg p-4 text-center backdrop-blur-sm">
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
        <div className="flex gap-2">
          <Button onClick={onRetry} size="sm" variant="outline">
            <RotateCwIcon />
            Try again
          </Button>
          <Button onClick={onRemove} size="sm" variant="ghost">
            {replacing ? <Undo2Icon /> : <Trash2Icon />}
            {replacing ? "Keep the old one" : "Remove"}
          </Button>
        </div>
      </div>
    );
  }
  const percent = Math.round(progress * 100);
  return (
    <div className="absolute inset-x-3 bottom-3 flex items-center gap-2 rounded-full bg-black/55 px-3 py-1.5 text-xs font-medium text-white tabular-nums backdrop-blur-md">
      <progress
        aria-label="Uploading picture"
        className="sr-only"
        max={100}
        value={percent}
      />
      <div
        aria-hidden
        className="h-1 grow overflow-hidden rounded-full bg-white/25"
      >
        <div
          className="h-full rounded-full bg-white transition-[width] duration-200 ease-out"
          style={{ width: `${percent}%` }}
        />
      </div>
      {percent < 100 ? `${percent}%` : "Saving…"}
    </div>
  );
}

function carriesFiles(event: DragEvent): boolean {
  return event.dataTransfer.types.includes("Files");
}

/** A place for a picture: chosen from the device or dropped on it. */
function EmptyImage({
  editable,
  onPick,
}: {
  editable: boolean;
  onPick: () => void;
}) {
  // Whether pictures are being dragged over it, to drop them in.
  const [over, setOver] = useState(false);
  if (!editable) {
    return (
      <div className="bg-muted text-muted-foreground flex aspect-video items-center justify-center rounded-lg text-sm">
        This picture didn’t finish uploading.
      </div>
    );
  }
  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- only shows where a dragged picture lands; the editor takes the drop
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed px-6 py-10 text-center transition-colors duration-150",
        over ? "border-primary bg-primary/10" : "border-input bg-muted/40"
      )}
      onDragEnter={(event) => {
        if (carriesFiles(event)) {
          setOver(true);
        }
      }}
      onDragLeave={(event) => {
        const next = event.relatedTarget;
        if (!(next instanceof Node && event.currentTarget.contains(next))) {
          setOver(false);
        }
      }}
      onDrop={() => setOver(false)}
    >
      <ImagePlusIcon aria-hidden className="text-muted-foreground size-6" />
      <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm">
        <Button onClick={onPick} size="sm" variant="outline">
          Choose a picture
        </Button>
        <span className="text-muted-foreground">or drop one here</span>
      </div>
      <p className="text-muted-foreground text-xs">
        Up to {MAX_IMAGE_BYTES / 1024 / 1024} MB. Public as soon as it’s
        uploaded.
      </p>
    </div>
  );
}

/** The picture's caption, typed under it, with keys out of it as at a line's end. */
function Caption({
  caption,
  editor,
  getPos,
  onChange,
  ref,
}: {
  caption: string;
  editor: Editor;
  getPos: () => number | undefined;
  onChange: (caption: string) => void;
  ref: Ref<HTMLInputElement>;
}) {
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const pos = getPos();
    const node = pos === undefined ? null : editor.state.doc.nodeAt(pos);
    const modified =
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
    if (
      !node ||
      pos === undefined ||
      modified ||
      event.nativeEvent.isComposing
    ) {
      return;
    }
    // On to the text after the picture, or back to the picture itself.
    const end = pos + node.nodeSize;
    if (event.key === "Enter") {
      event.preventDefault();
      newLineAt(editor, end);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      moveTo(editor, end);
    } else if (
      event.key === "ArrowUp" ||
      (event.key === "Backspace" && !caption)
    ) {
      event.preventDefault();
      editor.chain().focus().setNodeSelection(pos).run();
    }
  };
  return (
    <input
      aria-label="Caption"
      className="placeholder:text-muted-foreground/70 text-muted-foreground mt-2 w-full bg-transparent text-center text-sm outline-none"
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={onKeyDown}
      placeholder="Add a caption…"
      ref={ref}
      value={caption}
    />
  );
}

/** What the picture's place in the text says of it. */
function readImage(node: ProseMirrorNode) {
  const { alt, previous, title, upload } = node.attrs;
  return {
    alt: String(alt ?? ""),
    caption: String(title ?? ""),
    previous: typeof previous === "string" ? previous : null,
    uploadId: typeof upload === "string" ? upload : null,
  };
}

/** A picture in an article: waiting for one, uploading, or up, with its alt text and caption. */
function ImageView({
  node,
  editor,
  extension,
  getPos,
  selected,
  updateAttributes,
}: ReactNodeViewProps) {
  const options = extension.options as ImageOptions;
  const { uploadId, previous, alt, caption } = readImage(node);
  const upload = useImageUpload(uploadId);
  const src: string | undefined = node.attrs.src ?? upload?.preview;
  const editable = editor.isEditable;
  const altText = useRef<AltTextHandle>(null);
  const captionInput = useRef<HTMLInputElement>(null);
  // A picture just added, or put in place of another, asks for its alt text, once.
  const ask = upload?.ask ?? false;
  useEffect(() => {
    if (ask && uploadId) {
      markAsked(uploadId);
      altText.current?.ask();
    }
  }, [ask, uploadId]);

  const pick = async (multiple: boolean) => {
    const files = await pickImages(multiple);
    const pos = getPos();
    if (pos !== undefined) {
      putImages(editor, pos, files, options);
    }
  };
  // Out of the text, leaving the cursor where it was rather than nowhere.
  const remove = () => {
    const pos = getPos();
    if (pos !== undefined) {
      editor.chain().focus().setNodeSelection(pos).deleteSelection().run();
    }
  };
  // The new picture isn't kept: the one it was replacing comes back.
  const restore = () => {
    if (uploadId) {
      cancelImageUpload(uploadId);
    }
    updateAttributes({ previous: null, src: previous, upload: null });
  };

  return (
    <NodeViewWrapper as="figure" className="article-image">
      <div
        className={cn(
          "group/image relative overflow-hidden rounded-lg transition-shadow duration-150",
          selected && "ring-ring ring-offset-background ring-2 ring-offset-2"
        )}
        data-drag-handle=""
      >
        {src ? (
          <img
            alt={alt}
            className={cn(upload && !upload.error && "opacity-70")}
            draggable={false}
            src={src}
          />
        ) : (
          <EmptyImage editable={editable} onPick={() => pick(true)} />
        )}
        {upload && (
          <UploadState
            error={upload.error}
            onRemove={previous ? restore : remove}
            onRetry={() => retryImageUpload(upload.id)}
            progress={upload.progress}
            replacing={previous !== null}
          />
        )}
        {editable && src && (
          <AltText
            alt={alt}
            after={captionInput}
            onChange={(next) => updateAttributes({ alt: next })}
            ref={altText}
            shown={selected}
          />
        )}
        {editable && !upload?.error && (
          <ImageActions
            onCancel={restore}
            onRemove={remove}
            onReplace={() => pick(false)}
            replacing={previous !== null}
            shown={selected}
            up={Boolean(node.attrs.src)}
            uploading={upload !== undefined}
          />
        )}
      </div>
      {editable && src ? (
        <Caption
          caption={caption}
          editor={editor}
          getPos={getPos}
          onChange={(next) => updateAttributes({ title: next })}
          ref={captionInput}
        />
      ) : (
        caption && <figcaption>{caption}</figcaption>
      )}
    </NodeViewWrapper>
  );
}

/**
 * The article's picture as the editor draws it: waiting to be chosen,
 * uploading in its place, or up, with its alt text and caption edited on it.
 * Pictures pasted or dropped into the text upload to the website's media
 * server; dropped on an empty one, or pasted while it's selected, they fill
 * it. One whose replacement was lost, as by undoing and redoing it, gets its
 * old picture back.
 */
export const EditableImage = ArticleImage.extend<ImageOptions>({
  addAttributes() {
    return {
      ...this.parent?.(),
      /**
       * While another picture uploads to take its place, the address it had,
       * to bring back if that one isn't kept.
       */
      previous: { default: null, rendered: false },
    };
  },
  addNodeView: () => ReactNodeViewRenderer(ImageView),
  addOptions: () => ({ website: null }),
  addProseMirrorPlugins() {
    const { editor, options } = this;
    return [
      new Plugin({
        // A replacement lost without being kept or canceled, as by undoing
        // and redoing it, gives its picture back.
        appendTransaction: (transactions, _before, state) => {
          if (!transactions.some((tr) => tr.docChanged)) {
            return null;
          }
          const { tr } = state;
          state.doc.descendants((node, pos) => {
            const { previous, src, upload } = node.attrs;
            if (
              isImage(node) &&
              !src &&
              typeof previous === "string" &&
              !hasImageUpload(upload)
            ) {
              tr.setNodeMarkup(pos, undefined, {
                ...node.attrs,
                previous: null,
                src: previous,
                upload: null,
              });
            }
          });
          return tr.docChanged ? tr.setMeta("addToHistory", false) : null;
        },
        props: {
          handleDrop: (view, event, _slice, moved) => {
            const files = moved ? [] : imageFiles(event.dataTransfer);
            if (files.length === 0) {
              return false;
            }
            event.preventDefault();
            const at = view.posAtCoords({
              left: event.clientX,
              top: event.clientY,
            });
            const target =
              at && at.inside >= 0 ? view.state.doc.nodeAt(at.inside) : null;
            if (at && isImage(target) && isEmpty(target)) {
              putImages(editor, at.inside, files, options);
            } else {
              insertImages(editor, files, options, at?.pos);
            }
            return true;
          },
          handlePaste: (view, event) => {
            const files = imageFiles(event.clipboardData);
            if (files.length === 0) {
              return false;
            }
            // An empty picture selected takes them; one with a picture
            // keeps it, with them after it.
            const { selection } = view.state;
            const picture =
              selection instanceof NodeSelection && isImage(selection.node)
                ? selection.node
                : null;
            if (picture && isEmpty(picture)) {
              putImages(editor, selection.from, files, options);
            } else {
              insertImages(
                editor,
                files,
                options,
                picture ? selection.to : undefined
              );
            }
            return true;
          },
        },
        // A picture taken out of the text stops uploading, and all do with the editor.
        view: () => ({
          destroy: () => {
            for (const id of uploadsIn(editor.state.doc)) {
              cancelImageUpload(id);
            }
          },
          update: (view, before) => {
            if (view.state.doc === before.doc) {
              return;
            }
            const now = uploadsIn(view.state.doc);
            for (const id of uploadsIn(before.doc)) {
              if (!now.has(id)) {
                cancelImageUpload(id);
              }
            }
          },
        }),
      }),
    ];
  },
});
