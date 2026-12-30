/** Screenshots of the recorded answers, from a production build, into the folder given: run by hand. */
import path from "node:path";
import { chromium } from "playwright";
import { build, preview } from "vite";

const folder = process.argv[2];
if (folder === undefined) throw new Error("Give the folder the screenshots go in");

const RUNS = [
  "claude-code.claude-haiku-5-5",
  "claude-code.claude-sonnet-5-5",
  "copilot-cli.auto",
].flatMap((run) => [`${run}.own`, `${run}.openui`]);
const STREAMED = "week";

const root = import.meta.dirname;
await build({ root, logLevel: "warn" });
const server = await preview({ root, logLevel: "warn", preview: { port: 4399 } });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(String(error)));
  page.on("request", (request) => {
    if (!/^(http:\/\/localhost:4399|data:|blob:)/.test(request.url())) problems.push(request.url());
  });
  const shoot = async (query: string, name: string): Promise<void> => {
    await page.goto(`http://localhost:4399/?${query}`);
    await page.locator(".shown").first().waitFor();
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(folder, `${name}.png`), fullPage: true });
  };
  for (const run of RUNS) await shoot(`sample=${run}`, run);
  for (const format of ["own", "openui"]) {
    const run = `claude-code.claude-haiku-5-5.${format}`;
    await shoot(`sample=${run}&stream=${STREAMED}`, `streaming.${format}`);
  }
  console.log(problems.length === 0 ? "No errors, no request outside the page" : problems);
} finally {
  await browser.close();
  await server.close();
}
