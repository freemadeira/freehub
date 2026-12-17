import { cn } from "cn";
import { ImagePlusIcon, RotateCwIcon, Trash2Icon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { WebsiteConfig } from "@/config";
import { Field, TranslatedText } from "@/features/tickets/ticket-fields";
import { languageName } from "@/features/tickets/tickets-context";
import type { ImageMeta } from "@/lib/blog";
import { MAX_IMAGE_BYTES, uploadImage } from "@/lib/blog-actions";
import type { Texts } from "@/lib/tickets";
import { firstText } from "@/lib/tickets";
import { errorMessage } from "@/lib/utils";

interface Upload {
  file: File;
  preview: string;
  progress: number;
  error?: string;
}

/**
 * The picture the website shows for the event: uploaded, unencrypted, to the
 * website's media server, with what it shows in each language.
 */
export function CoverField({
  website,
  cover,
  alt,
  editable,
  onCover,
  onAlt,
  onTyped,
}: {
  website: WebsiteConfig;
  cover?: ImageMeta;
  alt: Texts;
  editable: boolean;
  onCover: (cover?: ImageMeta) => void;
  onAlt: (alt: Texts) => void;
  onTyped: () => void;
}) {
  const altId = useId();
  const picker = useRef<HTMLInputElement>(null);
  const [upload, setUpload] = useState<Upload>();
  const previewRef = useRef<string | null>(null);
  const uploadId = useRef(0);
  const [main = ""] = website.locales;

  useEffect(
    () => () => {
      uploadId.current = -1;
      if (previewRef.current) {
        URL.revokeObjectURL(previewRef.current);
      }
    },
    []
  );

  const send = async (file: File) => {
    const token = uploadId.current + 1;
    uploadId.current = token;
    const reuse = upload?.file === file;
    if (!reuse && previewRef.current) {
      URL.revokeObjectURL(previewRef.current);
    }
    const preview = reuse ? upload.preview : URL.createObjectURL(file);
    previewRef.current = preview;
    setUpload({ file, preview, progress: 0 });
    try {
      const image = await uploadImage(file, website, {
        onProgress: (progress) => {
          if (uploadId.current === token) {
            setUpload((current) => current && { ...current, progress });
          }
        },
      });
      if (uploadId.current !== token) {
        return;
      }
      onCover(image);
      URL.revokeObjectURL(preview);
      if (previewRef.current === preview) {
        previewRef.current = null;
      }
      setUpload(undefined);
    } catch (error) {
      if (uploadId.current !== token) {
        return;
      }
      setUpload(
        (current) => current && { ...current, error: errorMessage(error) }
      );
    }
  };

  if (!website.media) {
    return (
      <div className="flex flex-col gap-2">
        <Label>Cover</Label>
        <p className="text-muted-foreground bg-muted/60 rounded-xl px-3 py-2.5 text-xs">
          {website.name} has no media server for pictures yet: add{" "}
          <code>media</code> to its entry in <code>config.json</code> to give
          the event a cover.
        </p>
      </div>
    );
  }

  const shown = upload?.preview ?? cover?.url;
  return (
    <div className="flex flex-col gap-2">
      <Label>Cover</Label>
      {shown ? (
        <div className="group/cover relative overflow-hidden rounded-lg">
          <img
            alt={firstText(alt, website.locales)}
            className={cn(
              "image-outline aspect-video w-full rounded-lg object-cover",
              upload && !upload.error && "opacity-70"
            )}
            src={shown}
          />
          {upload?.error && (
            <div className="bg-background/85 absolute inset-0 flex flex-col items-center justify-center gap-2 p-3 text-center backdrop-blur-sm">
              <p className="text-destructive text-xs">{upload.error}</p>
              <div className="flex gap-1">
                <Button
                  onClick={() => send(upload.file)}
                  size="xs"
                  variant="outline"
                >
                  <RotateCwIcon />
                  Try again
                </Button>
                <Button
                  onClick={() => {
                    URL.revokeObjectURL(upload.preview);
                    if (previewRef.current === upload.preview) {
                      previewRef.current = null;
                    }
                    setUpload(undefined);
                  }}
                  size="xs"
                  variant="ghost"
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
          {upload && !upload.error && (
            <div className="absolute inset-x-2 bottom-2 h-1 overflow-hidden rounded-full bg-black/30">
              <div
                className="h-full bg-white transition-[width] duration-200 ease-out"
                style={{ width: `${Math.round(upload.progress * 100)}%` }}
              />
            </div>
          )}
          {editable && !upload && (
            <div className="absolute top-2 right-2 flex gap-1 opacity-0 transition-opacity duration-150 group-hover/cover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
              <Button
                onClick={() => picker.current?.click()}
                size="xs"
                variant="outline"
              >
                Change
              </Button>
              <Button
                aria-label="Remove cover"
                onClick={() => onCover()}
                size="icon-xs"
                variant="outline"
              >
                <Trash2Icon />
              </Button>
            </div>
          )}
        </div>
      ) : (
        <Button
          className="border-input h-24 rounded-lg border-dashed"
          disabled={!editable}
          onClick={() => picker.current?.click()}
          variant="ghost"
        >
          <ImagePlusIcon />
          Add a cover
        </Button>
      )}
      <input
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const [file] = event.target.files ?? [];
          event.target.value = "";
          if (file) {
            send(file);
          }
        }}
        ref={picker}
        type="file"
      />
      <p className="text-muted-foreground text-xs">
        Pictures up to {MAX_IMAGE_BYTES / 1024 / 1024} MB are public as soon as
        they’re uploaded.
      </p>
      {cover && (
        <Field
          hint="What the picture shows, for buyers who can’t see it."
          id={altId}
          label="Alt text"
        >
          <TranslatedText
            id={altId}
            locales={website.locales}
            onBlur={onTyped}
            onChange={onAlt}
            placeholder={`What it shows, in ${languageName(main)}`}
            readOnly={!editable}
            value={alt}
          />
        </Field>
      )}
    </div>
  );
}
