import type {
  InstalledApp,
  InstalledAppSummary,
  OperationEntry,
  RecordEntry,
} from "@the-office/contracts";
import { act, useState, type ReactNode } from "react";
import { expect } from "vitest";
import { PageHeadingProvider } from "../../../shell/page-heading.tsx";
import {
  buttonNamed,
  openPage,
  stubService,
  until,
  type Answer,
  type Answers,
  type Sent,
} from "../../../shell/page.fixtures.tsx";
import { OpenInstalledAppContext } from "./installed-app-context.ts";

// An Installed app of the Shop Project as the surface's tests read it.

export const APP_ID = "5b0e8a52-6a51-4c1e-9d3f-0f4a4a7f2b11";
export const APP_PATH = `/api/installed-apps/${APP_ID}`;
export const ADA = { userId: "ada", name: "Ada" };

export const APP: InstalledApp = {
  id: APP_ID,
  projectId: "shop",
  name: "home-server",
  mark: "production",
  server: {
    id: "6b0e8a52-6a51-4c1e-9d3f-0f4a4a7f2b12",
    name: "home-server",
    state: "reachable",
    unreachableReason: null,
  },
  setup: {
    state: "set-up",
    outOfDate: [],
    earlierVersion: false,
    checkedAt: "2026-12-20T14:31:00.000Z",
  },
  status: {
    version: "1.4.2",
    versionLine: 1,
    health: "healthy",
    healthLine: 0,
    healthReason: 'It shows "active".',
    readAt: "2026-12-20T14:31:00.000Z",
  },
  statusFailure: null,
  runningChange: null,
  operationsWithCommand: ["status"],
  permissions: {
    status: "off",
    logs: "off",
    restart: "off",
    "back-up": "off",
    update: "off",
    "any-command": "off",
  },
  fullAccess: "off",
  reachedWithFullAccessBy: [],
  fullAccessTurnedOn: null,
  fullAccessRemovalCommand: null,
  addedAt: "2026-12-20T14:00:00.000Z",
  addedBy: ADA,
  commands: {
    status: { line: "shop status", runAs: "account", timeLimitSeconds: 30 },
    logs: null,
    restart: null,
    "back-up": null,
    update: null,
  },
  statusFields: { versionFollows: "Version:", healthyTexts: ["active"], unhealthyTexts: [] },
  notes: { text: "", changedAt: null, changedBy: null },
  textsToHide: [],
  account: "office-home-server-k7f2",
  key: { fingerprint: "SHA256:key", madeAt: "2026-12-20T14:00:00.000Z", madeBy: ADA },
  setupCommand: "sudo bash setup",
  removalCommand: "sudo bash removal",
};

export function summaryOf(app: InstalledApp): InstalledAppSummary {
  const { id, projectId, name, mark, server, setup, status, statusFailure } = app;
  const { operationsWithCommand, permissions, runningChange } = app;
  const { fullAccess, reachedWithFullAccessBy } = app;
  return {
    id,
    projectId,
    name,
    mark,
    server,
    setup,
    status,
    statusFailure,
    runningChange,
    operationsWithCommand,
    permissions,
    fullAccess,
    reachedWithFullAccessBy,
  };
}

export function aStatusRun(minute: number, fields: Partial<OperationEntry> = {}): OperationEntry {
  const at = `2026-12-20T14:${String(minute).padStart(2, "0")}:00.000Z`;
  return {
    kind: "operation",
    id: `00000000-0000-4000-8000-0000000000${String(minute).padStart(2, "0")}`,
    at,
    by: { kind: "office" },
    operation: "status",
    commandLine: "shop status",
    runAs: "account",
    endedAt: at,
    ending: "succeeded",
    reason: null,
    why: null,
    exitCode: 0,
    approvedBy: null,
    backupSkippedBy: null,
    versionBefore: null,
    versionAfter: null,
    backupRunId: null,
    updateRunId: null,
    hasOutput: true,
    ...fields,
  };
}

export const recordOf = (rows: readonly RecordEntry[]) => () => ({
  status: 200,
  body: { rows, next: null, total: rows.length },
});

/** Opens a tab of `app` with the service answering `answers`. */
export async function openTab(
  Tab: () => ReactNode,
  app: InstalledApp,
  answers: Answers = {},
): Promise<{ readonly page: HTMLElement; readonly sent: readonly Sent[] }> {
  const sent = stubService(answers);
  const { page } = await openPage("/", {
    "/": () => (
      <PageHeadingProvider setPageHeading={() => undefined}>
        <OpenInstalledAppContext value={app}>
          <Tab />
        </OpenInstalledAppContext>
      </PageHeadingProvider>
    ),
  });
  return { page, sent };
}

export const THE_APP_CHANGES = "The app changes";

/** Opens a tab of `app` that shows it as `next` once "The app changes" is pressed, as an event does. */
export function openChangingTab(
  Tab: () => ReactNode,
  app: InstalledApp,
  next: InstalledApp,
  answers: Answers = {},
): ReturnType<typeof openTab> {
  function Changing(): ReactNode {
    const [shown, setShown] = useState(app);
    return (
      <OpenInstalledAppContext value={shown}>
        <Tab />
        <button onClick={() => setShown(next)}>{THE_APP_CHANGES}</button>
      </OpenInstalledAppContext>
    );
  }
  return openTab(Changing, app, answers);
}

/** An answer the service gives only once `give` is called. */
export function heldAnswer(): {
  readonly answer: () => Promise<Answer>;
  readonly give: (answered: Answer) => void;
} {
  let give!: (answered: Answer) => void;
  const held = new Promise<Answer>((resolve) => {
    give = resolve;
  });
  return { answer: () => held, give };
}

export function press(scope: ParentNode, name: string): void {
  act(() => buttonNamed(scope, name)?.click());
}

/** Types into a text area, which React hears only through its own value setter. */
export function typedInto(area: HTMLTextAreaElement, text: string): void {
  const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  act(() => {
    setValue?.call(area, text);
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

export function areaIn(page: HTMLElement): HTMLTextAreaElement {
  const area = page.querySelector("textarea");
  if (area === null) throw new Error("There is no text area.");
  return area;
}

export async function bodySent(sent: readonly Sent[], request: string): Promise<unknown> {
  await until(() => expect(sent.map((one) => one.request)).toContain(request));
  return sent.findLast((one) => one.request === request)?.body;
}
