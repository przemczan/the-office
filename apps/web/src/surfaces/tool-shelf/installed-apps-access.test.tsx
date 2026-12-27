import type { ServerInstalledApp, ShelfTool, ShelfToolAccess } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  shownText,
  stubService,
  until,
  type Answers,
  type Sent,
} from "../../shell/page.fixtures.tsx";
import { AccessTab } from "./access-tab.tsx";
import { OpenToolContext } from "./open-tool-context.ts";
import { ReviewInAddress } from "./review-dialog.tsx";
import { TOOL, TOOL_ID, toolVersion } from "./tool-shelf.fixtures.ts";

afterEach(closePage);

const PATH = `/api/shelf-tools/${TOOL_ID}`;
const RADAR = "50000000-0000-4000-8000-000000000001";
const LEDGER = "50000000-0000-4000-8000-000000000002";
const REMOVED = "50000000-0000-4000-8000-000000000003";
const NO_APP_YET = "Read the logs of Installed apps: No Installed app yet";

const STATUS = { key: "read-installed-app-status", reason: "To show the version." } as const;
const LOGS = { key: "read-installed-app-logs", reason: "To count errors." } as const;

/** Radar, open to Agents, and Ledger, whose logs are closed to them. */
const APPS: readonly ServerInstalledApp[] = [
  installedApp(RADAR, "Radar", "allowed"),
  installedApp(LEDGER, "Ledger", "off"),
];

function installedApp(
  id: string,
  name: string,
  logs: ServerInstalledApp["permissions"]["logs"],
): ServerInstalledApp {
  return {
    id,
    projectId: "shop",
    projectName: "Shop",
    name,
    mark: "production",
    server: {
      id: "60000000-0000-4000-8000-000000000001",
      name: "rack-1",
      state: "reachable",
      unreachableReason: null,
    },
    setup: { state: "set-up", outOfDate: [], earlierVersion: false, checkedAt: null },
    status: null,
    statusFailure: null,
    operationsWithCommand: ["status", "logs"],
    permissions: {
      status: "allowed",
      logs,
      restart: "off",
      "back-up": "off",
      update: "off",
      "any-command": "off",
    },
    fullAccess: "off",
    reachedWithFullAccessBy: [],
    runningChange: null,
  };
}

const allowed = (
  asked: Pick<ShelfToolAccess, "key" | "reason">,
  installedApps: string[],
): ShelfToolAccess => ({
  ...asked,
  setting: "allowed",
  projects: null,
  installedApps,
  people: null,
  givenBy: null,
});

const WATCH: ShelfTool = {
  ...TOOL,
  access: [allowed(STATUS, [RADAR, REMOVED]), allowed(LOGS, [])],
};
const ASKS_FIRST: ShelfTool = {
  ...TOOL,
  versionInUse: null,
  waitingVersion: 1,
  versions: [{ ...toolVersion(1), asksFor: [STATUS, LOGS] }],
};

const ok = (body: unknown) => () => ({ status: 200, body });

async function opened(tool: ShelfTool, path: string, answers: Answers = {}) {
  const sent = stubService({
    "GET /api/installed-apps": ok(APPS),
    "GET /api/shared-tabs": ok({ sharedTabs: [] }),
    [`GET ${PATH}/data`]: ok({
      dataFormat: 1,
      values: 0,
      bytes: 0,
      changedAt: null,
      copies: [],
    }),
    ...answers,
  });
  const { page } = await openPage(path, {
    "/": () => (
      <OpenToolContext value={tool}>
        <AccessTab />
        <ReviewInAddress />
      </OpenToolContext>
    ),
  });
  return { page, sent };
}

const dialog = (): HTMLElement => {
  const open = document.querySelector<HTMLElement>('[role="dialog"]');
  if (open === null) throw new Error("No window is open.");
  return open;
};

async function press(scope: ParentNode, name: string): Promise<void> {
  await until(() => expect(buttonNamed(scope, name)?.disabled).toBe(false));
  await act(async () => buttonNamed(scope, name)?.click());
}

async function tick(appId: string): Promise<void> {
  const box = (): HTMLInputElement | null => dialog().querySelector(`input[value="${appId}"]`);
  await until(() => expect(box()).not.toBeNull());
  await act(async () => box()?.click());
}

const changes = (sent: readonly Sent[]): Sent[] =>
  sent.filter(({ request }) => !request.startsWith("GET"));

describe("the Installed apps a tool may read", () => {
  it("are counted on their rows, without one removed since, and lead to the row with none", async () => {
    const { page } = await opened(WATCH, "/");

    await until(() =>
      expect(buttonNamed(page, "Read the status of Installed apps: 1 Installed app")).toBeDefined(),
    );
    expect(buttonNamed(page, "Pick Projects for all rows")).toBeUndefined();
    await press(page, "1 row has nothing picked yet");
    expect(document.activeElement).toBe(buttonNamed(page, NO_APP_YET));
  });

  it("are picked on the Access tab, each with where it runs and whether Agents may read it", async () => {
    const put = `PUT ${PATH}/installed-apps`;
    const { page, sent } = await opened(WATCH, "/", { [put]: ok(WATCH) });
    await press(page, NO_APP_YET);
    await tick(LEDGER);

    const words = shownText(dialog());
    expect(words).toContain("Installed apps whose logs it may read");
    expect(words).toContain("Shop · on rack-1");
    expect(words.match(/Agents may not read these logs\./g)).toHaveLength(1);
    await press(dialog(), "Save");

    await until(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
    expect(changes(sent)).toEqual([
      { request: put, body: { key: LOGS.key, installedApps: [LEDGER] } },
    ]);
  });

  it("say of a status what is closed to Agents, which these aren't", async () => {
    const { page } = await opened(WATCH, "/");
    await press(page, "Read the status of Installed apps: 1 Installed app");
    await until(() => expect(shownText(dialog())).toContain("Ledger"));
    expect(shownText(dialog())).not.toContain("Agents may not read");
  });

  it("are picked in a version's review and given with it, none on a row set to Off", async () => {
    const use = `POST ${PATH}/versions/1/use-reviewed`;
    const { sent } = await opened(ASKS_FIRST, "/?review=1", { [use]: ok(WATCH) });
    await press(dialog(), "Read the status of Installed apps: No Installed app yet");
    await tick(RADAR);
    await press(dialog(), "Save");
    expect(
      buttonNamed(dialog(), "Read the status of Installed apps: 1 Installed app"),
    ).toBeDefined();
    const logs = dialog().querySelector(
      '[role="group"][aria-label="Read the logs of Installed apps"]',
    )!;
    await press(logs, "Off");
    await press(dialog(), "Allow 1 and use version 1");

    expect(changes(sent)).toEqual([
      {
        request: use,
        body: {
          access: { [STATUS.key]: "allowed", [LOGS.key]: "off" },
          projects: {},
          installedApps: { [STATUS.key]: [RADAR] },
        },
      },
    ]);
  });
});
