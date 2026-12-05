// The screenshots of the sample office, Dunder Mifflin Scranton from The Office (`npm run
// screenshots`, after `npm run build`), run by playwright.screenshots.config.ts alone, on a fresh
// service replaying ./sessions.jsonl in the order the sessions open here. Every name is a
// fictional character of the show: no real person.
import { test } from "@playwright/test";
import { prepareForShots } from "./capture.ts";
import { writeHistory } from "./history.ts";
import { startLiveSessions } from "./live.ts";
import { seedOffice } from "./seed.ts";
import { pageShots, takePageShots } from "./shots.ts";

test.describe.configure({ mode: "serial", timeout: 600_000 });

test.use({
  colorScheme: "dark",
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
  timezoneId: "Etc/UTC",
});

test("the sample office", async ({ page }) => {
  const office = await seedOffice(page.request);
  const live = await startLiveSessions(page, office);
  await writeHistory(page.request, office);
  // The chat drawer the live phase left open belongs to that phase.
  await page.evaluate(() => sessionStorage.clear());
  await prepareForShots(page);
  await takePageShots(page, office, pageShots(live));
});
