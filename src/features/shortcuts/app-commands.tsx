import type { ReactNode } from "react";
import {
  createContext,
  lazy,
  Suspense,
  use,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

import { usePlaces } from "@/components/app-link";
import { ConfirmLogout } from "@/components/user-menu";
import { getConfig } from "@/config";
import { docsPath } from "@/features/docs/docs-context";
import { drivePath } from "@/features/drive/drive-context";
import { INBOX_PATH } from "@/features/inbox/inbox-path";
import { MAP_PATH } from "@/features/map/map-path";
import type { PaletteStart } from "@/features/palette/palette-context";
import { PaletteContext } from "@/features/palette/palette-context";
import { useProjectInView } from "@/features/projects/use-project-in-view";
import { SEARCH_PATH } from "@/features/search/search-path";
import { useObservableValue } from "@/hooks/use-observable-value";
import { useShortcut, useShortcuts } from "@/hooks/use-shortcut";
import { hasBlossom } from "@/lib/blossom";
import { logout } from "@/lib/login";
import { canEdit } from "@/lib/model";
import { focusedElement, returnFocus } from "@/lib/opener";
import { unsynced$ } from "@/lib/publish";
import { PROJECT_KEYS, SHORTCUTS } from "@/lib/shortcuts";

const loadQuickCard = () => import("@/features/card/quick-card");
const loadSaveLinkDialog = () => import("@/features/catalogs/save-link-dialog");
const loadShortcutsDialog = () =>
  import("@/features/shortcuts/shortcuts-dialog");
const loadCommandPalette = () => import("@/features/palette/command-palette");

const QuickCard = lazy(async () => {
  const module = await loadQuickCard();
  return { default: module.QuickCard };
});

const SaveLinkDialog = lazy(async () => {
  const module = await loadSaveLinkDialog();
  return { default: module.SaveLinkDialog };
});

const ShortcutsDialog = lazy(async () => {
  const module = await loadShortcutsDialog();
  return { default: module.ShortcutsDialog };
});

const CommandPalette = lazy(async () => {
  const module = await loadCommandPalette();
  return { default: module.CommandPalette };
});

/**
 * Mounts a newly-loaded dialog closed for one frame before opening it so Base
 * UI runs its entrance transition on the very first open too.
 */
function DeferredOpen({
  open,
  children,
}: {
  open: boolean;
  children: (open: boolean) => ReactNode;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return children(open && ready);
}

/** What can be done from anywhere in the app, by button or by shortcut. */
export interface AppCommands {
  /** Whether there's a board the user can add cards to. */
  canAddCards: boolean;
  /** A new card, on the board that fits where it's opened. */
  newCard: () => void;
  /** The command palette, or one of its lists, like the statuses a card can move to. */
  openPalette: (start?: PaletteStart) => void;
  /** The page's own search where it has one, or else search of everything. */
  search: () => void;
  /** The list of keyboard shortcuts. */
  showShortcuts: () => void;
}

const AppCommandsContext = createContext<AppCommands | null>(null);

export function useAppCommands(): AppCommands {
  const commands = use(AppCommandsContext);
  if (!commands) {
    throw new Error("useAppCommands needs an AppCommandsProvider.");
  }
  return commands;
}

interface AppCommandsProviderProps {
  pubkey: string;
  /** Starts a new project. */
  onNewProject: () => void;
  children: ReactNode;
}

/** The app's commands, the shortcuts that run them, and the dialogs they open. */
export function AppCommandsProvider({
  pubkey,
  onNewProject,
  children,
}: AppCommandsProviderProps) {
  const { boards, catalogs, projects } = usePlaces();
  const [, navigate] = useLocation();
  const pending = useObservableValue(unsynced$) ?? 0;
  const [creating, setCreating] = useState(false);
  const [everCreated, setEverCreated] = useState(false);
  const [saving, setSaving] = useState(false);
  const [everSaved, setEverSaved] = useState(false);
  const [helping, setHelping] = useState(false);
  const [everHelped, setEverHelped] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // What had focus as a dialog opened, to give it back to as it closes. One
  // opened from the palette gives it back to what had focus before the palette.
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const [palette, setPalette] = useState<{
    open: boolean;
    session: number;
    start?: PaletteStart;
  }>({ open: false, session: 0 });
  const paletteOpen = useRef(palette.open);
  useEffect(() => {
    paletteOpen.current = palette.open;
    if (palette.open) {
      // Warm dialogs reachable from the palette so picking one feels instant.
      loadQuickCard();
      loadSaveLinkDialog();
      loadShortcutsDialog();
    }
  }, [palette.open]);
  useEffect(() => {
    // Warm the command palette once the page settles so ⌘K opens without delay.
    if ("requestIdleCallback" in window) {
      const idle = window.requestIdleCallback(() => {
        loadCommandPalette();
      });
      return () => window.cancelIdleCallback(idle);
    }
    const timer = setTimeout(() => {
      loadCommandPalette();
    }, 1500);
    return () => clearTimeout(timer);
  }, []);
  // Docs and Drive go to the project in view.
  const here = useProjectInView();
  const canAddCards = boards.some((board) => canEdit(board, pubkey));
  const canSaveLinks = projects.some(
    (project) =>
      canEdit(project, pubkey) &&
      (catalogs.get(project.address)?.catalogs.length ?? 0) > 0
  );

  const commands = useMemo<AppCommands>(() => {
    const keepOpener = () => {
      if (!paletteOpen.current) {
        setOpener(focusedElement());
      }
    };
    return {
      canAddCards,
      newCard: () => {
        if (canAddCards) {
          keepOpener();
          setEverCreated(true);
          setCreating(true);
        } else {
          toast("No board to add cards to");
        }
      },
      openPalette: (start) => {
        keepOpener();
        setPalette(({ session }) => ({
          open: true,
          session: session + 1,
          start,
        }));
      },
      search: () => {
        const field =
          document.querySelector<HTMLInputElement>("[data-page-search]");
        if (field) {
          field.focus();
          field.select();
        } else {
          navigate(SEARCH_PATH);
        }
      },
      showShortcuts: () => {
        keepOpener();
        setEverHelped(true);
        setHelping(true);
      },
    };
  }, [canAddCards, navigate]);

  const closePalette = () => setPalette((now) => ({ ...now, open: false }));

  // From fields too, as other shortcuts with Ctrl or ⌘ work; pressed again, it closes.
  useShortcut(
    SHORTCUTS["palette.open"],
    () => (palette.open ? closePalette() : commands.openPalette()),
    { inFields: true }
  );

  useShortcuts([
    { keys: SHORTCUTS["search.open"], run: commands.search },
    { keys: SHORTCUTS["shortcuts.show"], run: commands.showShortcuts },
    { keys: SHORTCUTS["card.new"], run: commands.newCard },
    {
      keys: SHORTCUTS["go.project"],
      run: () => commands.openPalette("projects"),
    },
    { keys: SHORTCUTS["go.board"], run: () => commands.openPalette("boards") },
    { keys: SHORTCUTS["go.home"], run: () => navigate("/") },
    { keys: SHORTCUTS["go.inbox"], run: () => navigate(INBOX_PATH) },
    {
      enabled: getConfig().map !== undefined,
      keys: SHORTCUTS["go.map"],
      run: () => navigate(MAP_PATH),
    },
    {
      enabled: here !== undefined,
      keys: SHORTCUTS["go.docs"],
      run: () => here && navigate(docsPath(here)),
    },
    {
      enabled: here !== undefined && hasBlossom(),
      keys: SHORTCUTS["go.drive"],
      run: () => here && navigate(drivePath(here)),
    },
    // In the sidebar's order, which numbers them.
    ...PROJECT_KEYS.map((keys, index) => {
      const project = projects[index];
      return {
        enabled: project !== undefined,
        keys,
        run: () => project && navigate(`/p/${project.slug}`),
      };
    }),
  ]);

  return (
    <AppCommandsContext value={commands}>
      <PaletteContext value={commands.openPalette}>{children}</PaletteContext>
      {everCreated && (
        <Suspense fallback={null}>
          <DeferredOpen open={creating}>
            {(shown) => (
              <QuickCard
                finalFocus={returnFocus(opener)}
                onOpenChange={setCreating}
                open={shown}
                pubkey={pubkey}
              />
            )}
          </DeferredOpen>
        </Suspense>
      )}
      {everSaved && (
        <Suspense fallback={null}>
          <DeferredOpen open={saving}>
            {(shown) => (
              <SaveLinkDialog
                finalFocus={returnFocus(opener)}
                onOpenChange={setSaving}
                open={shown}
                pubkey={pubkey}
              />
            )}
          </DeferredOpen>
        </Suspense>
      )}
      {everHelped && (
        <Suspense fallback={null}>
          <DeferredOpen open={helping}>
            {(shown) => (
              <ShortcutsDialog
                finalFocus={returnFocus(opener)}
                onOpenChange={setHelping}
                open={shown}
              />
            )}
          </DeferredOpen>
        </Suspense>
      )}
      {palette.session > 0 && (
        <Suspense fallback={null}>
          <DeferredOpen open={palette.open}>
            {(shown) => (
              <CommandPalette
                commands={{
                  canAddCards,
                  here,
                  // Changes the relay hasn't taken yet would wait on this device.
                  logOut: () => (pending > 0 ? setLeaving(true) : logout()),
                  newCard: commands.newCard,
                  newProject: onNewProject,
                  pubkey,
                  saveLink: canSaveLinks
                    ? () => {
                        if (!paletteOpen.current) {
                          setOpener(focusedElement());
                        }
                        setEverSaved(true);
                        setSaving(true);
                      }
                    : undefined,
                  showShortcuts: commands.showShortcuts,
                }}
                finalFocus={returnFocus(opener)}
                onOpenChange={(open) => {
                  if (!open) {
                    closePalette();
                  }
                }}
                open={shown}
                session={palette.session}
                start={palette.start}
              />
            )}
          </DeferredOpen>
        </Suspense>
      )}
      <ConfirmLogout
        onOpenChange={setLeaving}
        open={leaving}
        pending={pending}
      />
    </AppCommandsContext>
  );
}
