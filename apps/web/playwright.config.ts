import { defineConfig, devices } from "@playwright/test";
import { E2E_STORAGE_STATE } from "./e2e/e2e-user.ts";
import { workersByIdleCpus } from "../../idle-cpus.ts";
import {
  E2E_DOMAIN_NAMES,
  E2E_DOMAINS,
  DOMAINS_WITHOUT_HIRES,
  HIRING_FILE,
  QUEUE_FILE,
  UPDATES_FILE,
  domainFiles,
  filesWithoutDomain,
  isDomain,
  type E2eDomain,
  type E2eLevel,
} from "./e2e/domains.ts";

// Off OFFICE_PORT, so the tests run beside npm run dev.
const PORT = 4390;

// Not Playwright's default, half of os.cpus(): that counts every core of the computer, even in a
// run environment capped below it or beside another Task's run, where that many Chromiums beside
// the service exhaust the CPUs and the tests time out.
const WORKERS = workersByIdleCpus();

/** The built web app and service, with the environment `serve-office.ts` reads besides its port. */
export function officeServer(env: Readonly<Record<string, string>> = {}) {
  return {
    // Serves the built web app and service: npm run build first (npm run verify does).
    command: "node e2e/serve-office.ts",
    url: `http://127.0.0.1:${PORT}/api/health`,
    env: { ...env, OFFICE_PORT: String(PORT) },
    reuseExistingServer: false,
    timeout: 60_000,
    stdout: "ignore" as const,
  };
}

/** What the run is told by `e2e/run-e2e.ts`: one domain (every one when unset) at one level. */
export interface E2eSelection {
  readonly domain?: E2eDomain;
  readonly level: E2eLevel;
}

const isPhone = (file: string): boolean => file.endsWith(".phone.e2e.ts");

const inFiles = (files: readonly string[]): string[] => files.map((file) => `**/${file}`);

/**
 * The run of a selection: the same projects for every one, each taking the files of its own among
 * the selected domain's. `chromium` and `phone` run the files that run in parallel, then `queue`
 * and `updates` run alone and last.
 */
export function officeRun({ domain, level }: E2eSelection) {
  const stray = filesWithoutDomain();
  if (stray.length > 0) {
    throw new Error(
      `Every e2e file belongs to a domain (e2e/domains.ts); these don't: ${stray.join(", ")}`,
    );
  }
  const files = domain === undefined ? Object.values(E2E_DOMAINS).flat() : domainFiles(domain);
  const alone = [QUEUE_FILE, UPDATES_FILE];
  // The Planner and a Developer are hired by the first tests of people.e2e.ts (`@hires`), which
  // the Task tests of the other domains build on.
  const needsHires =
    !files.includes(HIRING_FILE) &&
    (domain === undefined || !DOMAINS_WITHOUT_HIRES.includes(domain));
  const browser = { ...devices["Desktop Chrome"], storageState: E2E_STORAGE_STATE };
  return defineConfig({
    testDir: "e2e",
    testMatch: "**/*.e2e.ts",
    outputDir: "e2e-results/artifacts",
    workers: WORKERS,
    // A busy workstation makes a test slow, not wrong. The scripts' `--retries=1` adds one retry,
    // whose test the list reporter marks "flaky" in its summary, so none stays hidden.
    timeout: 60_000,
    expect: { timeout: 15_000 },
    forbidOnly: !!process.env["CI"],
    reporter: [["list"]],
    use: {
      baseURL: `http://localhost:${PORT}`,
      trace: "retain-on-failure",
      // Windows and drawers come and go over 300ms, which a test reading a box or a screenshot
      // would catch midway: they appear and go at once, and a test of motion asks for it.
      reducedMotion: "reduce",
    },
    // The smoke level is set here, not as --grep, which Playwright doesn't apply to a project
    // others depend on (setup and chromium, before queue and updates).
    ...(level === "smoke" && { grep: /@smoke/ }),
    projects: [
      // Every request needs a signed-in device (spec §2.10): first, the run's fresh Office gets its
      // first user through the first-user page, whose signed-in device every other project starts
      // with. Playwright runs it whatever the command line picks, as a project others depend on.
      {
        name: "setup",
        use: { ...devices["Desktop Chrome"] },
        testMatch: "**/sign-in.setup.ts",
        grep: /./,
      },
      ...(needsHires
        ? [
            {
              name: "hires",
              use: browser,
              testMatch: inFiles([HIRING_FILE]),
              grep: /@hires/,
              dependencies: ["setup"],
            },
          ]
        : []),
      {
        name: "chromium",
        use: browser,
        testMatch: inFiles(files.filter((file) => !alone.includes(file) && !isPhone(file))),
        testIgnore: "**/*.phone.e2e.ts",
        dependencies: needsHires ? ["setup", "hires"] : ["setup"],
      },
      // The phone shell at a phone's size (Desktop Chrome: WebKit isn't installed), beside chromium.
      {
        name: "phone",
        use: {
          ...browser,
          viewport: { width: 390, height: 844 },
          hasTouch: true,
          isMobile: true,
        },
        testMatch: inFiles(files.filter(isPhone)),
        dependencies: needsHires ? ["setup", "hires"] : ["setup"],
      },
      // The queue is one for the Office and any release weighs all of it: its test runs alone,
      // after every other file.
      {
        name: "queue",
        use: browser,
        testMatch: inFiles(files.filter((file) => file === QUEUE_FILE)),
        dependencies: ["chromium", "phone"],
      },
      // A scheduled Office update holds every Start and each Task's next Stage: it runs alone, last.
      {
        name: "updates",
        use: browser,
        testMatch: inFiles(files.filter((file) => file === UPDATES_FILE)),
        dependencies: ["queue"],
      },
    ],
    webServer: officeServer(),
  });
}

/** Every test of every domain, for the screenshots run to build on. */
export const fullRun = officeRun({ level: "full" });

const selected = process.env["E2E_DOMAIN"];
if (selected !== undefined && !isDomain(selected)) {
  throw new Error(`E2E_DOMAIN is ${selected}; the domains are ${E2E_DOMAIN_NAMES.join(", ")}.`);
}

// What `npm run test:e2e` runs (e2e/run-e2e.ts sets the environment): the smoke tests of every
// domain, or of the one named, and every test with E2E_LEVEL=full.
export default officeRun({
  ...(selected !== undefined && { domain: selected }),
  level: process.env["E2E_LEVEL"] === "full" ? "full" : "smoke",
});
