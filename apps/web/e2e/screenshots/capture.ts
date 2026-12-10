// The screenshots' shared helper: where they go, what is hidden in them and what each waits for.
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";

/** Where the shots are committed: 1440×900 at a device pixel ratio of 2, so 2880×1800. */
export const SCREENSHOTS = path.resolve(import.meta.dirname, "../../../../docs/screenshots");

/** The Office's own clock in every shot, 14:30 UTC on the seeded day (`seed.ts`). */
export const SEEDED_NOW = fixedClock();

/** No cursor, caret, scrollbar or toast in a shot; nothing else is hidden. */
const HIDE_CHROME = `
  *, *::before, *::after { cursor: none !important; caret-color: transparent !important; }
  * { scrollbar-width: none !important; }
  *::-webkit-scrollbar { display: none !important; width: 0 !important; height: 0 !important; }
  .toasts { display: none !important; }
`;

/**
 * The latest 14:30 UTC at least a quarter of an hour ago: the seeded day's, so the sample office's
 * records, made as the run goes, are moved back to it and none lies in the service's future.
 */
function fixedClock(): Date {
  const earlier = new Date(Date.now() - 15 * 60_000);
  const today = Date.UTC(
    earlier.getUTCFullYear(),
    earlier.getUTCMonth(),
    earlier.getUTCDate(),
    14,
    30,
  );
  return new Date(today <= earlier.getTime() ? today : today - 24 * 60 * 60_000);
}

/** Fixes the clock and hides the browser's own chrome, for every page the browser opens. */
export async function prepareForShots(page: Page): Promise<void> {
  await page.clock.setFixedTime(SEEDED_NOW);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  // The running version's commit and the last check, and when each Files space last answered, are
  // the service's own wall-clock times, which no seeded record holds: they read as a while before
  // the fixed clock. A Files space's file contents are below these addresses, never at them.
  for (const address of ["**/api/office-update", "**/api/files-spaces", "**/api/files-spaces/*"]) {
    await page.route(address, async (route) => {
      const response = await route.fetch();
      const answer: unknown = await response.json();
      await route.fulfill({ response, json: beforeTheClock(answer) });
    });
  }
}

/** How long before the fixed clock a time after it is moved to. */
const BEFORE_THE_CLOCK_MS = 40 * 60_000;

/** `value` with every timestamp after `SEEDED_NOW` moved to `BEFORE_THE_CLOCK_MS` before it. */
function beforeTheClock(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(beforeTheClock);
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, field]) => [key, beforeTheClock(field)]),
    );
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
    const time = Date.parse(value);
    if (time > SEEDED_NOW.getTime()) {
      return new Date(SEEDED_NOW.getTime() - BEFORE_THE_CLOCK_MS).toISOString();
    }
  }
  return value;
}

/**
 * Shows `path`, waits for `ready` and for the page to stop loading, then writes `<name>.png`. A
 * shot waits on what it must show, never on a pause.
 */
export async function takeShot(
  page: Page,
  name: string,
  {
    path: route,
    ready,
    arrange,
  }: {
    readonly path?: string;
    readonly ready: (page: Page) => Locator;
    readonly arrange?: (page: Page) => Promise<void>;
  },
): Promise<void> {
  if (route) await page.goto(route);
  await expect(ready(page).first()).toBeVisible();
  await page.addStyleTag({ content: HIDE_CHROME });
  await arrange?.(page);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(page.locator("html")).toHaveAttribute("data-palette", "dark");
  const loading = page.locator('[aria-busy="true"], [style*="nns-shimmer"]');
  // A page that reloads as events arrive may start loading again as the shot is taken: such a
  // shot is thrown away and taken again.
  await expect(async () => {
    await expect(loading).toHaveCount(0);
    // The status strip's Activity figure shows once its first read is in.
    await expect(
      page
        .getByRole("status", { name: "Status strip" })
        .getByRole("button", { name: /^Activity:/ }),
    ).toBeVisible();
    // Nothing is pointing at anything: the mouse rests outside the page.
    await page.mouse.move(0, 0);
    const picture = await page.screenshot({ animations: "disabled" });
    expect(await loading.count()).toBe(0);
    await writeFile(path.join(SCREENSHOTS, `${name}.png`), picture);
  }).toPass({ timeout: 60_000 });
}
