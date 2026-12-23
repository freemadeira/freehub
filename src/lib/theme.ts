import { BehaviorSubject } from "rxjs";

import { readStorage, writeStorage } from "@/lib/utils";

export type Theme = "light" | "dark" | "system";

const THEME_KEY = "theme";
const INK = "#090506";
const WHITE = "#ffffff";

const media = window.matchMedia("(prefers-color-scheme: dark)");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function savedTheme(): Theme {
  const saved = readStorage(THEME_KEY);
  return saved === "light" || saved === "dark" ? saved : "system";
}

export const theme$ = new BehaviorSubject<Theme>(savedTheme());

function isDark(theme: Theme): boolean {
  return theme === "dark" || (theme === "system" && media.matches);
}

function rgb(color: string): [number, number, number] | undefined {
  const context = document
    .createElement("canvas")
    .getContext("2d", { willReadFrequently: true });
  if (!context) {
    return undefined;
  }
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
  return [red, green, blue];
}

/** The phone's status bar, and an installed app's title bar, take the page's background. */
function paintBars(): void {
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]'
  );
  const background = window
    .getComputedStyle(document.documentElement)
    .getPropertyValue("--background")
    .trim();
  // As rgb(), which every browser and phone reads here.
  const channels = background ? rgb(background) : undefined;
  if (meta && channels) {
    meta.content = `rgb(${channels.join(" ")})`;
  }
}

/** Puts a theme on the page with nothing fading to it, until what it returns lets things fade again. */
function paint(theme: Theme): () => void {
  const dark = isDark(theme);
  const freeze = document.createElement("style");
  freeze.textContent = "*,*::before,*::after{transition:none!important}";
  document.head.append(freeze);
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
  void window.getComputedStyle(document.body).opacity;
  paintBars();
  return () => freeze.remove();
}

function apply(theme: Theme): void {
  const release = paint(theme);
  requestAnimationFrame(release);
}

function origin(event: Event): [number, number] {
  // Keyboard presses arrive as trusted clicks with detail === 0 and (0, 0) coordinates.
  if (event instanceof MouseEvent && event.isTrusted && event.detail > 0) {
    return [event.clientX, event.clientY];
  }
  if (event.target instanceof Element) {
    const { x, y, width, height } = event.target.getBoundingClientRect();
    if (width > 0 || height > 0) {
      return [x + width / 2, y + height / 2];
    }
  }
  return [window.innerWidth / 2, window.innerHeight / 2];
}

/** The switch on screen, until it's done or another takes over. */
let running: ViewTransition | undefined;

/** Light spreads out from where it was picked, like a sunrise; for dark it draws back there. */
async function sunrise(event: Event): Promise<void> {
  const root = document.documentElement;
  const [x, y] = origin(event);
  root.style.setProperty("--sun-x", `${x}px`);
  root.style.setProperty("--sun-y", `${y}px`);
  let release: (() => void) | undefined;
  const transition = document.startViewTransition(() => {
    // The theme as it is by now: another may have been picked since.
    root.dataset.themeSwitch = isDark(theme$.value) ? "dark" : "light";
    release = paint(theme$.value);
  });
  running = transition;
  try {
    await transition.ready;
  } catch {
    // Another switch, or a click, cut this one short.
  }
  // Even then, only once the theme is on the page.
  await transition.finished;
  // Only now: a second look at every style would cost the first frames.
  release?.();
  if (running === transition) {
    running = undefined;
    delete root.dataset.themeSwitch;
  }
}

/** While a switch runs, clicks land on the root: this ends it and passes them on. */
function passClickOn(event: MouseEvent): void {
  if (!running || event.target !== document.documentElement) {
    return;
  }
  running.skipTransition();
  const under = document.elementFromPoint(event.clientX, event.clientY);
  if (under instanceof HTMLElement || under instanceof SVGElement) {
    const target = under.closest<HTMLElement>(
      "a, button, input, label, textarea, [role], [tabindex]"
    );
    target?.focus({ preventScroll: true });
    target?.click();
  }
}

export function setTheme(theme: Theme, event: Event): void {
  writeStorage(THEME_KEY, theme === "system" ? null : theme);
  theme$.next(theme);
  const changed =
    isDark(theme) !== document.documentElement.classList.contains("dark");
  if (changed && !reducedMotion.matches && "startViewTransition" in document) {
    sunrise(event);
  } else {
    apply(theme);
  }
}

export function startTheme(): void {
  apply(theme$.value);
  document.addEventListener("click", passClickOn);
  media.addEventListener("change", () => {
    if (theme$.value === "system") {
      apply("system");
    }
  });
}

function luminance([red, green, blue]: [number, number, number]): number {
  const [r = 0, g = 0, b = 0] = [red, green, blue].map((value) => {
    const channel = value / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Uses the org accent for primary surfaces, with whichever text color reads better on it. */
export function applyAccent(color: string | undefined): void {
  if (!(color && CSS.supports("color", color))) {
    return;
  }
  const channels = rgb(color);
  if (!channels) {
    return;
  }
  const light = luminance(channels);
  const inkContrast = (light + 0.05) / (luminance([9, 5, 6]) + 0.05);
  const whiteContrast = 1.05 / (light + 0.05);
  const root = document.documentElement.style;
  root.setProperty("--primary", color);
  root.setProperty(
    "--primary-foreground",
    inkContrast >= whiteContrast ? INK : WHITE
  );
  // Under the pointer it lightens, unless white text would fade on it or it's white already.
  const fades = inkContrast < whiteContrast && whiteContrast < 8.5;
  if (fades || light > 0.93) {
    root.setProperty("--primary-shift", "black 12%");
  }
}
