import type { InstalledApp } from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  typed,
  until,
} from "../../../shell/page.fixtures.tsx";
import { ChangeInstalledAppDialog } from "./change-installed-app-dialogs.tsx";
import { InstalledAppCommandsTab } from "./commands-tab.tsx";
import { useOpenInstalledApp } from "./installed-app-context.ts";
import {
  APP,
  APP_PATH,
  areaIn,
  aStatusRun,
  bodySent,
  heldAnswer,
  openChangingTab,
  openTab,
  press,
  recordOf,
  summaryOf,
  THE_APP_CHANGES,
  typedInto,
} from "./installed-apps.fixtures.tsx";
import { ProjectInstalledAppsSection } from "./installed-apps-section.tsx";
import { InstalledAppNotesTab } from "./notes-tab.tsx";
import { InstalledAppRecordTab } from "./record-tab.tsx";
import { InstalledAppServerSetupTab } from "./server-setup-tab.tsx";

vi.mock("../project-page.tsx", async () => {
  const { PROJECT } = await import("../overview/overview.fixtures.ts");
  return { useOpenProject: () => PROJECT };
});

afterEach(closePage);

const LIST = "GET /api/projects/shop/installed-apps";
const ok = (body: unknown) => () => ({ status: 200, body });

describe("A Project's Installed apps", () => {
  it("lists each app with how it stands, having its status read once where it is old", async () => {
    const down = {
      ...summaryOf(APP),
      id: "7b0e8a52-6a51-4c1e-9d3f-0f4a4a7f2b13",
      name: "test-bench",
      mark: "test" as const,
      server: {
        ...APP.server,
        name: "bench",
        state: "unreachable" as const,
        unreachableReason: "Nothing answers on port 22.",
      },
    };
    const statusFailure = {
      at: "2026-12-20T15:00:00.000Z",
      reason: "It ran past its time limit.",
    };
    const reading = `POST ${APP_PATH}/readings/status`;
    const sent = stubService({
      [LIST]: ok({ apps: [{ ...summaryOf(APP), statusFailure }, down], removed: [] }),
      [reading]: ok({ run: null, failure: null }),
    });
    const { page } = await openPage("/", { "/": ProjectInstalledAppsSection });
    await until(() => expect(page.querySelectorAll(".installed-apps-row")).toHaveLength(2));

    const rows = [...page.querySelectorAll(".installed-apps-row")].map(
      ({ textContent }) => textContent,
    );
    expect(rows[0]).toContain("Production");
    expect(rows[0]).toContain("Healthy");
    expect(rows[0]).toContain("1.4.2 · read");
    expect(rows[1]).toContain("Unreachable");
    expect(rows[1]).not.toContain("Healthy");
    expect(await bodySent(sent, reading)).toEqual({ onlyIfOld: true });
    expect(rows[0]).toContain("It ran past its time limit.");
    // The answer reads the list again, which must not ask a second time.
    await until(() => expect(sent.filter(({ request }) => request === LIST)).toHaveLength(2));
    expect(sent.filter(({ request }) => request === reading)).toHaveLength(1);
  });
});

function ChangeOpenApp(): ReactNode {
  return <ChangeInstalledAppDialog app={useOpenInstalledApp()} onClose={() => undefined} />;
}

describe("Changing an Installed app", () => {
  it("saves a new name with the mark someone else saved meanwhile", async () => {
    const change = `PUT ${APP_PATH}`;
    const markedTest = { ...APP, mark: "test" as const };
    const { page, sent } = await openChangingTab(ChangeOpenApp, APP, markedTest, {
      [change]: ok(markedTest),
    });
    typed(document.body, "Name", "attic");

    press(page, THE_APP_CHANGES);
    press(document, "Save");

    expect(await bodySent(sent, change)).toEqual({ name: "attic", mark: "test" });
  });
});

describe("An Installed app's commands", () => {
  it("saves a new command whole and says to run the setup again", async () => {
    const change = `PUT ${APP_PATH}/commands/logs`;
    const { page, sent } = await openTab(InstalledAppCommandsTab, APP, {
      [change]: ok({ ...APP, setup: { ...APP.setup, state: "out-of-date", outOfDate: ["logs"] } }),
    });
    expect(page.textContent).toContain("On the Server");

    press(page, "Set Logs");
    expect(buttonNamed(page, "Save")?.disabled).toBe(true);
    typedInto(areaIn(page), "journalctl -u shop -n 500");
    typed(page, "Time limit", "2");
    press(page, "Save");
    expect(buttonNamed(page, "Save")?.disabled).toBe(true);
    typed(page, "Time limit", "20");
    press(page, "Save");

    expect(await bodySent(sent, change)).toEqual({
      command: { line: "journalctl -u shop -n 500", runAs: "account", timeLimitSeconds: 20 },
    });
    await until(() =>
      expect(document.body.textContent).toContain("Logs saved. Run the setup on the Server again."),
    );
  });

  it("tries the Status fields on the last status as they are typed, then saves them", async () => {
    const trial = `POST ${APP_PATH}/status-field-trials`;
    const change = `PUT ${APP_PATH}/commands/status`;
    const { page, sent } = await openTab(InstalledAppCommandsTab, APP, {
      [trial]: ok({
        reading: {
          version: null,
          versionLine: null,
          health: "unhealthy",
          healthLine: null,
          healthReason: '"ok" is missing.',
        },
      }),
      [change]: ok(APP),
    });

    press(page, "Change Status");
    typed(page, "Healthy when it shows", "ok");

    const fields = {
      versionFollows: "Version:",
      healthyTexts: ["active", "ok"],
      unhealthyTexts: [],
    };
    await until(() =>
      expect(sent.findLast(({ request }) => request === trial)?.body).toEqual(fields),
    );
    await until(() => expect(page.textContent).toContain('"ok" is missing.'));

    typed(page, "Version follows", "v".repeat(201));
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(sent.findLast(({ request }) => request === trial)?.body).toEqual(fields);
    expect(page.textContent).toContain('"ok" is missing.');
    typed(page, "Version follows", "Version:");
    press(page, "Save");
    expect(await bodySent(sent, change)).toEqual({
      command: APP.commands.status,
      statusFields: fields,
    });
  });
});

describe("An Installed app's commands being edited", () => {
  it("says to run the setup again though the app shows the save before it is answered", async () => {
    const change = `PUT ${APP_PATH}/commands/logs`;
    const line = "journalctl -u shop";
    const saved: InstalledApp = {
      ...APP,
      commands: { ...APP.commands, logs: { line, runAs: "account", timeLimitSeconds: 30 } },
      setup: { ...APP.setup, state: "out-of-date", outOfDate: ["logs"] },
    };
    const { answer, give } = heldAnswer();
    const { page, sent } = await openChangingTab(InstalledAppCommandsTab, APP, saved, {
      [change]: answer,
    });
    press(page, "Set Logs");
    typedInto(areaIn(page), line);
    press(page, "Save");
    await bodySent(sent, change);

    press(page, THE_APP_CHANGES);
    give({ status: 200, body: saved });

    await until(() =>
      expect(document.body.textContent).toContain("Logs saved. Run the setup on the Server again."),
    );
  });

  it("keeps one open as another is opened", async () => {
    const { page } = await openTab(InstalledAppCommandsTab, APP);

    press(page, "Set Logs");
    typedInto(areaIn(page), "journalctl -u shop");
    press(page, "Set Restart");

    expect(page.querySelectorAll("textarea")).toHaveLength(2);
    expect(areaIn(page).value).toBe("journalctl -u shop");
  });
});

const withNotes = (text: string): InstalledApp => ({ ...APP, notes: { ...APP.notes, text } });

describe("An Installed app's Notes", () => {
  it("says so when someone else saves them while they are edited", async () => {
    const { page } = await openChangingTab(
      InstalledAppNotesTab,
      withNotes("Paths"),
      withNotes("Useful commands"),
    );
    press(page, "Edit");
    typedInto(areaIn(page), "Paths and quirks");
    expect(page.textContent).not.toContain("changed while you were editing");

    press(page, THE_APP_CHANGES);

    expect(page.textContent).toContain("Notes changed while you were editing");
    expect(areaIn(page).value).toBe("Paths and quirks");
  });

  it("holds Notes that look like a secret once, and saves them all the same", async () => {
    const change = `PUT ${APP_PATH}/notes`;
    const { page, sent } = await openTab(InstalledAppNotesTab, APP, {
      [change]: (body) =>
        (body as { evenWithSecret: boolean }).evenWithSecret
          ? { status: 200, body: { saved: true, app: APP } }
          : { status: 200, body: { saved: false, secretOnLine: 2 } },
    });
    press(page, "Edit");
    typedInto(areaIn(page), "MQTT\npassword = tuna");
    press(page, "Save");
    await until(() => expect(page.textContent).toContain("Line 2 looks like a secret"));

    press(page, "Go back to it");
    const area = areaIn(page);
    expect(area.value.slice(area.selectionStart, area.selectionEnd)).toBe("password = tuna");
    press(page, "Save");
    await until(() => expect(buttonNamed(page, "Save it all the same")).toBeDefined());
    press(page, "Save it all the same");

    await until(() => expect(page.querySelector("textarea")).toBeNull());
    expect(await bodySent(sent, change)).toEqual({
      text: "MQTT\npassword = tuna",
      evenWithSecret: true,
    });
  });
});

describe("An Installed app's setup", () => {
  it("shows the whole command, checks it and reads the first status, or says why not", async () => {
    const isNew = {
      ...APP,
      status: null,
      setup: { ...APP.setup, state: "not-set-up" as const, checkedAt: null },
    };
    const check = `POST ${APP_PATH}/setup-check`;
    const reading = `POST ${APP_PATH}/readings/status`;
    let refused = true;
    const { page, sent } = await openTab(InstalledAppServerSetupTab, isNew, {
      [check]: () =>
        refused
          ? { status: 422, body: { message: "No.", reasons: ["Nothing answers on port 22."] } }
          : { status: 200, body: { ...APP, status: null } },
      [reading]: ok({ run: null, failure: null }),
    });
    expect(page.textContent).toContain("Not set up");
    expect(page.textContent).toContain("Never checked");
    expect(page.textContent).toContain(APP.setupCommand);
    expect(page.textContent).toContain("home-server needs sudo when a command runs as root");

    press(page, "Check the setup");
    await until(() => expect(page.textContent).toContain("Nothing answers on port 22."));
    refused = false;
    press(page, "Check the setup");

    expect(await bodySent(sent, reading)).toEqual({ onlyIfOld: false });
  });

  it("isn't checked while the Server's host key waits, and says why", async () => {
    const server = { ...APP.server, state: "host-key-changed" as const };
    const { page } = await openTab(InstalledAppServerSetupTab, { ...APP, server });

    const check = buttonNamed(page, "Check the setup");
    expect(check?.disabled).toBe(true);
    expect(check?.title).toBe("home-server's host key changed.");
  });

  it("asks once before it makes a new key", async () => {
    const key = `POST ${APP_PATH}/key`;
    const { page, sent } = await openTab(InstalledAppServerSetupTab, APP, { [key]: ok(APP) });

    press(page, "Make a new key");
    expect(sent.some(({ request }) => request === key)).toBe(false);
    const dialog = document.querySelector('[role="dialog"]');
    if (dialog === null) throw new Error("Nothing asked.");
    press(dialog, "Make a new key");

    await bodySent(sent, key);
  });
});

describe("An Installed app's record", () => {
  it("folds The Office's own Status readings in a row, and narrows by what is asked", async () => {
    const byAda = aStatusRun(20, { by: { kind: "user", userId: "ada", name: "Ada" } });
    const { page, sent } = await openTab(InstalledAppRecordTab, APP, {
      [`GET ${APP_PATH}/record?show=all`]: recordOf([
        aStatusRun(31),
        aStatusRun(30),
        byAda,
        aStatusRun(10),
      ]),
      [`GET ${APP_PATH}/record?show=settings`]: recordOf([]),
    });
    await until(() => expect(page.querySelectorAll(".installed-app-record > li")).toHaveLength(3));
    expect(page.textContent).toContain("Status, 2 times");

    act(() => page.querySelector<HTMLButtonElement>(".fold-button")?.click());
    await until(() => expect(page.querySelectorAll(".is-inner > li")).toHaveLength(2));

    press(page, "Settings");
    await bodySent(sent, `GET ${APP_PATH}/record?show=settings`);
  });

  it("folds one tool's readings of Status and Logs apart from another's", async () => {
    const watch = {
      kind: "tool",
      toolId: "7d1f0a52-6a3e-4f0c-9b1e-3f5a2f0c7d11",
      name: "App watch",
    } as const;
    const radar = { ...watch, toolId: "8d1f0a52-6a3e-4f0c-9b1e-3f5a2f0c7d11", name: "Radar" };
    const { page } = await openTab(InstalledAppRecordTab, APP, {
      [`GET ${APP_PATH}/record?show=all`]: recordOf([
        aStatusRun(31, { by: watch, operation: "logs" }),
        aStatusRun(30, { by: watch }),
        aStatusRun(20, { by: radar }),
      ]),
    });
    await until(() => expect(page.querySelectorAll(".installed-app-record > li")).toHaveLength(2));
    expect(page.textContent).toContain("Status and Logs, 2 times");
    expect(page.textContent).toContain("The tool App watch");
    expect(page.textContent).toContain("The tool Radar");
  });
});
