import { cn } from "cn";
import type { FormEvent } from "react";
import { useId, useState } from "react";

import { ColorPicker } from "@/components/color-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FolderIcon } from "@/features/drive/file-icon";
import type { DriveFolder } from "@/lib/drive";
import { updateFolder } from "@/lib/drive-actions";
import type { Color } from "@/lib/palette";
import type { Project } from "@/lib/project";

/** Emoji for folders, roughly by what they hold. */
const EMOJI = [
  "📁 📂 🗂️ 📦 🗃️ 🗄️ 📚 📖 📝 📄 📑 🧾 📊 📈 💼 🏷️ 🔖 📌 📎 🗓️",
  "📷 🎞️ 🎬 🎥 🎨 🖼️ 🎵 🎧 🎙️ 🎤 🖌️ ✏️ 🧩 💡 🚀 ⭐ 🔥 ✨ 🎯 🏆",
  "💰 💳 🧮 🏦 🧑‍💻 💻 🖥️ 🛠️ ⚙️ 🔒 🔑 🧪 📣 💬 ✉️ 📞 🤝 👥 🌍 ❤️",
].flatMap((row) => row.split(" "));

function StyleForm({
  project,
  folder,
  onDone,
}: {
  project: Project;
  folder: DriveFolder;
  onDone: () => void;
}) {
  const [color, setColor] = useState<Color>(folder.color ?? "blue");
  const [icon, setIcon] = useState(folder.icon ?? "");
  const colorLabel = useId();
  const save = (event: FormEvent) => {
    event.preventDefault();
    updateFolder(project, folder, {
      color: color === "blue" ? null : color,
      icon: icon || null,
    });
    onDone();
  };
  return (
    <form className="flex flex-col gap-5" onSubmit={save}>
      <DialogHeader>
        <DialogTitle className="truncate">{folder.name}</DialogTitle>
      </DialogHeader>
      <div className="bg-muted/60 flex items-center justify-center rounded-2xl py-6">
        <FolderIcon folder={{ color, icon: icon || undefined }} size="xl" />
      </div>
      <div className="flex flex-col gap-2">
        <span
          className="text-muted-foreground text-xs font-medium"
          id={colorLabel}
        >
          Color
        </span>
        <ColorPicker
          aria-labelledby={colorLabel}
          onChange={setColor}
          value={color}
        />
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex h-6 items-center justify-between">
          <span className="text-muted-foreground text-xs font-medium">
            Emoji
          </span>
          {icon && (
            <Button
              onClick={() => setIcon("")}
              size="xs"
              type="button"
              variant="ghost"
            >
              Remove
            </Button>
          )}
        </div>
        <div className="grid grid-cols-10 gap-0.5">
          {EMOJI.map((item) => (
            <button
              aria-label={item}
              aria-pressed={icon === item}
              className={cn(
                "hover:bg-accent focus-visible:bg-accent flex aspect-square items-center justify-center rounded-lg text-xl leading-none transition-colors duration-150 outline-none",
                icon === item && "bg-primary/15 hover:bg-primary/20"
              )}
              key={item}
              onClick={() => setIcon(icon === item ? "" : item)}
              type="button"
            >
              {item}
            </button>
          ))}
        </div>
      </div>
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="ghost" />}>
          Cancel
        </DialogClose>
        <Button type="submit">Save</Button>
      </DialogFooter>
    </form>
  );
}

/** Picks a folder's color and the emoji on it. */
export function FolderStyleDialog({
  project,
  folder,
  onOpenChange,
}: {
  project: Project;
  folder: DriveFolder | undefined;
  onOpenChange: (open: boolean) => void;
}) {
  // Keep the last folder visible while the closing fade runs.
  const [shown, setShown] = useState(folder);
  if (folder && folder !== shown) {
    setShown(folder);
  }
  return (
    <Dialog onOpenChange={onOpenChange} open={folder !== undefined}>
      <DialogContent showCloseButton={false}>
        {shown && (
          <StyleForm
            folder={shown}
            key={shown.id}
            onDone={() => onOpenChange(false)}
            project={project}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
