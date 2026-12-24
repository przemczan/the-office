import type { InstalledApp, Now, OperationEntry, RunningChange } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buttonNamed,
  closePage,
  shownText,
  until,
  type Answers,
} from "../../../shell/page.fixtures.tsx";
import { ChangeButtons } from "./change-buttons.tsx";
import { ChangeDialog } from "./change-dialogs.tsx";
import { InstalledAppNote } from "./installed-app-note.tsx";
import {
  ADA,
  APP,
  APP_PATH,
  aStatusRun,
  bodySent,
  openTab,
  press,
  recordOf,
} from "./installed-apps.fixtures.tsx";
import { InstalledAppOverviewTab } from "./overview-tab.tsx";
import { RunWindow } from "./run-window.tsx";

vi.mock("../project-page.tsx", async () => {
  const { PROJECT } = await import("../overview/overview.fixtures.ts");
  return { useOpenProject: () => PROJECT };
});

afterEach(closePage);

const ok = (body: unknown) => () => ({ status: 200, body });

const command = (line: string) => ({ line, runAs: "root" as const, timeLimitSeconds: 600 });

const READY: InstalledApp = {
  ...APP,
  operationsWithCommand: ["status", "restart", "back-up", "update"],
  commands: {
    ...APP.commands,
    restart: command("systemctl restart shop"),
    "back-up": command("shop back-up"),
    update: command("shop update"),
  },
};
const NO_BACK_UP: InstalledApp = {
  ...READY,
  operationsWithCommand: ["status", "restart", "update"],
  commands: { ...READY.commands, "back-up": null },
};

const BACKUP_ID = "00000000-0000-4000-8000-000000000040";
const UPDATE_ID = "00000000-0000-4000-8000-000000000041";

function aChange(fields: Partial<RunningChange> = {}): RunningChange {
  return {
    runId: BACKUP_ID,
    operation: "back-up",
    by: { kind: "user", ...ADA },
    startedAt: "2026-12-20T14:40:00.000Z",
    followedUntil: "2026-12-20T15:40:00.000Z",
    connectionLost: null,
    updateRunId: null,
    ...fields,
  };
}

function aRun(fields: Partial<OperationEntry> & { readonly output?: string | null }) {
  const run = {
    ...aStatusRun(40),
    id: BACKUP_ID,
    by: { kind: "user" as const, ...ADA },
    operation: "back-up" as const,
    commandLine: "shop back-up",
    runAs: "root" as const,
    output: "Copying the data",
    cutBytes: 0,
    ...fields,
  };
  return { ...run, hasOutput: run.output !== null };
}

const runAt = (id: string): string => `GET ${APP_PATH}/record/${id}`;
const FIRE_ALARM_NOW: Now = {
  needsYou: [],
  waitingForYou: [],
  running: [],
  queue: [],
  shaping: [],
  tokensToday: { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 },
  desks: { inUse: 0, limit: 4 },
  usageWindows: [],
  fireAlarm: {
    since: "2026-12-20T14:40:00.000Z",
    way: "asap",
    stopping: false,
    paused: [],
    goingOn: [],
    resumeTokens: 0,
  },
};
const fireAlarmOn: Answers = { "GET /api/now": ok(FIRE_ALARM_NOW) };
const updateRequest = `POST ${APP_PATH}/changes/update`;
const updating = ok({ ...READY, runningChange: aChange({ updateRunId: UPDATE_ID }) });

const dialogText = (): string => document.querySelector('[role="dialog"]')?.textContent ?? "";
const openButtons = (app: InstalledApp, answers: Answers = {}) =>
  openTab(() => <ChangeButtons app={app} />, app, answers);
const openUpdate = (app: InstalledApp, answers: Answers = {}) =>
  openTab(
    () => <ChangeDialog app={app} operation="update" onClose={() => undefined} />,
    app,
    answers,
  );
const openRun = (app: InstalledApp, runId: string, answers: Answers) =>
  openTab(() => <RunWindow app={app} runId={runId} onClose={() => undefined} />, app, answers);

describe("Back up, Restart and Update in an Installed app's head", () => {
  it.each<[string, InstalledApp, string]>([
    ["it has no command", { ...READY, commands: APP.commands }, "No command yet."],
    [
      "another change runs",
      { ...READY, runningChange: aChange({ operation: "restart" }) },
      "Restart is running, started by Ada",
    ],
    [
      "its Server can't be reached",
      { ...READY, server: { ...APP.server, state: "unreachable" } },
      "home-server can't be reached.",
    ],
    [
      "the setup never ran",
      { ...READY, setup: { ...APP.setup, state: "not-set-up" } },
      "Run the setup on the Server first.",
    ],
    [
      "the setup is an earlier version's",
      { ...READY, setup: { ...APP.setup, state: "out-of-date", earlierVersion: true } },
      "from an earlier version of The Office",
    ],
    [
      "the Server has an earlier command",
      { ...READY, setup: { ...APP.setup, state: "out-of-date", outOfDate: ["update"] } },
      "The Server still has the earlier command.",
    ],
  ])("holds Update while %s, saying so", async (_, app, reason) => {
    const { page } = await openButtons(app);

    const update = buttonNamed(page, "Update");
    expect(update?.disabled).toBe(true);
    expect(update?.title).toContain(reason);
  });

  it("asks once with the exact command before a Restart", async () => {
    const restart = `POST ${APP_PATH}/changes/restart`;
    const { page, sent } = await openButtons(READY, { [restart]: updating });

    press(page, "Restart");
    expect(dialogText()).toContain("systemctl restart shop");
    expect(dialogText()).toContain("Runs as root");
    expect(sent.some(({ request }) => request === restart)).toBe(false);
    press(document.querySelector('[role="dialog"]') ?? page, "Restart");

    expect(await bodySent(sent, restart)).toEqual({ skipBackup: false, backUpFirst: false });
  });

  it("backs a Production app up before its update", async () => {
    const { page, sent } = await openButtons(READY, { [updateRequest]: updating });

    press(page, "Update");
    expect(dialogText()).toContain("shop back-up");
    expect(dialogText()).toContain("shop update");
    press(document, "Back up and update");

    expect(await bodySent(sent, updateRequest)).toEqual({ skipBackup: false, backUpFirst: true });
  });

  it("asks again before a Production app is updated without a backup", async () => {
    const { page, sent } = await openButtons(READY, { [updateRequest]: updating });

    press(page, "Update");
    act(() => document.querySelector<HTMLElement>('[role="checkbox"]')?.click());
    press(document.querySelector('[role="dialog"]') ?? page, "Update");
    expect(document.body.textContent).toContain("The record will say you skipped it.");
    expect(sent.some(({ request }) => request === updateRequest)).toBe(false);
    press(document, "Update without a backup");

    expect(await bodySent(sent, updateRequest)).toEqual({ skipBackup: true, backUpFirst: false });
  });

  it("says a Production app has no Back up command, and updates it only without one", async () => {
    const { page, sent } = await openButtons(NO_BACK_UP, { [updateRequest]: updating });

    press(page, "Update");
    expect(dialogText()).toContain("home-server has no Back up command.");
    expect(buttonNamed(document, "Back up and update")).toBeUndefined();
    press(document.querySelector('[role="dialog"]') ?? page, "Update");
    press(document, "Update without a backup");

    expect(await bodySent(sent, updateRequest)).toEqual({ skipBackup: true, backUpFirst: false });
  });

  it("updates a Test app without a backup, and without asking again", async () => {
    const test = { ...READY, mark: "test" as const };
    const { page, sent } = await openButtons(test, { [updateRequest]: updating });

    press(page, "Update");
    press(document.querySelector('[role="dialog"]') ?? page, "Update");

    expect(await bodySent(sent, updateRequest)).toEqual({ skipBackup: false, backUpFirst: false });
  });
});

describe("The window that asks before an update", () => {
  it.each<[string, InstalledApp, Answers, string]>([
    [
      "another change runs",
      { ...READY, runningChange: aChange({ operation: "restart" }) },
      {},
      "Restart is running, started by Ada",
    ],
    [
      "its Server can't be reached",
      { ...READY, server: { ...APP.server, state: "unreachable" } },
      {},
      "home-server can't be reached.",
    ],
    ["the fire alarm is on", READY, fireAlarmOn, "The fire alarm is on."],
  ])("waits while %s, never offering to skip the backup", async (_, app, answers, reason) => {
    await openUpdate(app, answers);

    await until(() => expect(buttonNamed(document, "Back up and update")?.title).toContain(reason));
    expect(buttonNamed(document, "Back up and update")?.disabled).toBe(true);
    expect(dialogText()).not.toContain("Nothing backs it up first");
  });

  it("offers it without a backup while the Server lacks the Back up command", async () => {
    const setup = { ...APP.setup, state: "out-of-date" as const, outOfDate: ["back-up" as const] };
    await openUpdate({ ...READY, setup });

    expect(dialogText()).toContain("Nothing backs it up first");
    expect(buttonNamed(document, "Update")?.disabled).toBe(false);
    press(document, "Update");
    expect(buttonNamed(document, "Update without a backup")?.disabled).toBe(false);
  });
});

describe("The window of a change", () => {
  it("shows the backup going on, with its update not started yet", async () => {
    const app = { ...READY, runningChange: aChange({ updateRunId: UPDATE_ID }) };
    const run = aRun({ ending: null, endedAt: null, exitCode: null, updateRunId: UPDATE_ID });
    const { sent } = await openRun(app, BACKUP_ID, { [runAt(BACKUP_ID)]: ok(run) });

    await until(() => expect(dialogText()).toContain("Copying the data"));
    expect(dialogText()).toContain("Update on home-server");
    expect(dialogText()).toContain("Running");
    expect(dialogText()).toContain("of at most 10 min");
    expect(dialogText()).toContain("Closing this window stops nothing");
    const [backUp, update] = document.querySelectorAll<HTMLButtonElement>(".installed-app-phase");
    expect(backUp?.getAttribute("aria-pressed")).toBe("true");
    expect(update?.disabled).toBe(true);
    expect(sent.some(({ request }) => request === runAt(UPDATE_ID))).toBe(false);
  });

  it("says why an update didn't start after its backup failed, and offers it without one", async () => {
    const reason = "The backup before it failed: it ended with exit code 1.";
    const { sent } = await openRun(READY, UPDATE_ID, {
      [runAt(BACKUP_ID)]: ok(aRun({ ending: "failed", exitCode: 1, updateRunId: UPDATE_ID })),
      [runAt(UPDATE_ID)]: ok(
        aRun({
          id: UPDATE_ID,
          operation: "update",
          commandLine: "shop update",
          ending: "did-not-start",
          exitCode: null,
          reason,
          backupRunId: BACKUP_ID,
          output: null,
        }),
      ),
      [updateRequest]: updating,
    });

    await until(() => expect(dialogText()).toContain("The update didn't start"));
    expect(dialogText()).toContain(reason);
    await until(() => expect(dialogText()).toContain("Copying the data"));
    press(document, "Update without a backup");
    expect(document.body.textContent).toContain("The record will say you skipped it.");
    // The run stays under the question, its button of the same name with it.
    const footer = [...document.querySelectorAll("button")].filter(
      (button) => shownText(button) === "Update without a backup",
    );
    act(() => footer.at(-1)?.click());

    expect(await bodySent(sent, updateRequest)).toEqual({ skipBackup: true, backUpFirst: false });
  });

  it("says a lost connection leaves the command going, never that it ended", async () => {
    const connectionLost = {
      since: "2026-12-20T14:41:00.000Z",
      triedAt: "2026-12-20T14:42:00.000Z",
    };
    const app = { ...READY, runningChange: aChange({ connectionLost }) };
    await openRun(app, BACKUP_ID, {
      [runAt(BACKUP_ID)]: ok(aRun({ ending: null, endedAt: null, exitCode: null })),
    });

    await until(() => expect(dialogText()).toContain("Connection lost"));
    expect(dialogText()).toContain("The connection to home-server was lost at");
    expect(dialogText()).toContain("The command goes on, on the Server.");
    expect(dialogText()).not.toContain("Succeeded");
  });

  it("says when it can't tell how a change ended, with what Status read since", async () => {
    const reason = "The Server was restarted while it ran. It may have ended halfway.";
    const reading = `POST ${APP_PATH}/readings/status`;
    const readAt = "2026-12-20T14:50:00.000Z";
    const status = APP.status && { ...APP.status, version: "1.5.0", readAt };
    const run = aRun({ ending: "not-known", exitCode: null, reason });
    const { sent } = await openRun({ ...READY, status }, BACKUP_ID, {
      [runAt(BACKUP_ID)]: ok(run),
      [reading]: ok({ run: null, failure: null }),
    });

    await until(() => expect(dialogText()).toContain("The Office can't tell how this ended"));
    expect(dialogText()).toContain(reason);
    expect(dialogText()).toContain("Status read since: 1.5.0, Healthy.");
    press(document, "Read again");
    await bodySent(sent, reading);
  });
});

describe("The window of a change that ended", () => {
  it("says why Status wasn't read since", async () => {
    const reason = "It ran past its time limit of 30 seconds.";
    const reading = { run: null, failure: { at: "2026-12-20T14:50:00.000Z", reason } };
    await openRun(READY, BACKUP_ID, {
      [runAt(BACKUP_ID)]: ok(aRun({ ending: "not-known", exitCode: null })),
      [`GET ${APP_PATH}/readings/status`]: ok(reading),
    });

    await until(() => expect(dialogText()).toContain("Status wasn't read since."));
    await until(() => expect(dialogText()).toContain(reason));
  });

  it("leaves the output where its reader scrolled to while it ran", async () => {
    let run = aRun({ ending: null, endedAt: null, exitCode: null });
    await openRun({ ...READY, runningChange: aChange() }, BACKUP_ID, {
      [runAt(BACKUP_ID)]: () => ({ status: 200, body: run }),
    });
    await until(() => expect(dialogText()).toContain("Copying the data"));
    const output = document.querySelector(".installed-app-output");
    if (output === null) throw new Error("There is no output.");
    Object.defineProperties(output, {
      scrollHeight: { value: 500 },
      clientHeight: { value: 100 },
    });
    act(() => {
      output.scrollTop = 40;
      output.dispatchEvent(new Event("scroll", { bubbles: true }));
    });

    run = aRun({ output: "Copying the data\nDone" });
    // The window shown again reads the run again, sooner than its next read.
    act(() => void window.dispatchEvent(new Event("visibilitychange")));

    await until(() => expect(dialogText()).toContain("Done"));
    expect(dialogText()).toContain("Succeeded");
    expect(document.querySelector(".installed-app-output")).toBe(output);
    expect(output.scrollTop).toBe(40);
  });
});

describe("A change on an Installed app's page", () => {
  it("is named under the head while it runs, with a way to follow it", async () => {
    const app = { ...READY, runningChange: aChange({ updateRunId: UPDATE_ID }) };
    const { page } = await openTab(() => <InstalledAppNote app={app} />, app);

    expect(page.textContent).toContain("Back up, before the update, is running");
    expect(page.textContent).toContain("Started by Ada");
    expect(page.querySelector("a")?.getAttribute("href")).toContain(BACKUP_ID);
  });

  it("is among the newest three in Last runs", async () => {
    const changes = [44, 43, 42, 41].map((minute) =>
      aStatusRun(minute, { operation: "restart", by: { kind: "user", ...ADA } }),
    );
    const { page } = await openTab(InstalledAppOverviewTab, READY, {
      [`GET ${APP_PATH}/readings/status`]: ok({ run: null, failure: null }),
      [`GET ${APP_PATH}/record?show=changes`]: recordOf(changes),
    });

    const card = (): Element | null => page.querySelector(".installed-app-record-card");
    await until(() => expect(card()?.textContent?.match(/Restart/g)).toHaveLength(3));
  });
});
