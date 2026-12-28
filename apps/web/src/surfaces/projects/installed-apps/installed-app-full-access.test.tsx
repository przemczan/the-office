import type { InstalledApp, ServerInstalledApp } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { buttonNamed, closePage, until } from "../../../shell/page.fixtures.tsx";
import { ReachedNotes } from "./installed-app-note.tsx";
import {
  ADA,
  APP,
  APP_ID,
  APP_PATH,
  aStatusRun,
  bodySent,
  heldAnswer,
  openChangingTab,
  openTab,
  press,
  recordOf,
  summaryOf,
  THE_APP_CHANGES,
} from "./installed-apps.fixtures.tsx";
import { InstalledAppPermissionsTab } from "./permissions-tab.tsx";
import { RunDetails } from "./run-window.tsx";
import { InstalledAppServerSetupTab } from "./server-setup-tab.tsx";

afterEach(closePage);

const ok = (body: unknown) => () => ({ status: 200, body });

const OTHER_ID = "00000000-0000-4000-8000-0000000000aa";
const TEST_APP: InstalledApp = { ...APP, mark: "test" };
const WAITING: InstalledApp = {
  ...TEST_APP,
  permissions: { ...APP.permissions, "any-command": "asked-first" },
  fullAccess: "waiting-for-the-server",
  fullAccessTurnedOn: {
    at: "2026-12-20T15:00:00.000Z",
    by: ADA,
    checkedAt: null,
    setupCommand: "sudo bash full-access-setup",
  },
  fullAccessRemovalCommand: "sudo bash full-access-removal",
};
const ON: InstalledApp = { ...WAITING, fullAccess: "on" };
const TURNED_OFF: InstalledApp = {
  ...TEST_APP,
  fullAccessRemovalCommand: "sudo bash full-access-removal",
};

/** Every app on the Server: the open one and another Project's. */
const onServer = (app: InstalledApp, otherMark: "production" | "test"): ServerInstalledApp[] => [
  { ...summaryOf(app), projectName: "Shop" },
  { ...summaryOf(APP), id: OTHER_ID, name: "till", mark: otherMark, projectName: "Cafe" },
];

const EVERYWHERE = "GET /api/installed-apps";
const PERMISSIONS = `PUT ${APP_PATH}/permissions`;
const dialog = (): HTMLElement => {
  const open = document.querySelector<HTMLElement>('[role="dialog"]');
  if (open === null) throw new Error("There is no window.");
  return open;
};

function type(input: HTMLInputElement, text: string): void {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setValue?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function pickAnyCommand(page: HTMLElement, setting: string): void {
  const row = page.querySelector('.installed-app-setting[aria-label="Any command"]');
  const tab = [...(row?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])].find(
    ({ textContent }) => textContent === setting,
  );
  act(() => tab?.click());
}

async function askToTurnOn(app: InstalledApp, otherMark: "production" | "test") {
  const opened = await openTab(InstalledAppPermissionsTab, app, {
    [EVERYWHERE]: ok(onServer(app, otherMark)),
    [PERMISSIONS]: ok(WAITING),
  });
  const tile = [...opened.page.querySelectorAll<HTMLElement>(".installed-app-levels label")].find(
    (label) => label.querySelector("b")?.textContent === "Full access",
  );
  act(() => tile?.querySelector("input")?.click());
  press(opened.page, "Save");
  await until(() => expect(dialog().textContent).toContain("Cafe, till"));
  return opened;
}

describe("Turning Full access on", () => {
  it("asks first, naming the other apps it reaches, and sends the confirmation", async () => {
    const { sent } = await askToTurnOn(TEST_APP, "test");
    expect(dialog().textContent).toContain(`Turn on Full access to ${APP.server.name}?`);
    expect(dialog().textContent).toContain("Each waits for your approval.");
    expect(dialog().querySelector("input")).toBeNull();
    expect(sent.map(({ request }) => request)).not.toContain(PERMISSIONS);

    press(dialog(), "Turn on Full access");
    expect(await bodySent(sent, PERMISSIONS)).toMatchObject({
      permissions: { "any-command": "asked-first" },
      fullAccessConfirmation: {},
    });
  });

  it("takes the Server's name typed while another app there is Production", async () => {
    const { sent } = await askToTurnOn(TEST_APP, "production");
    const turnOn = () => buttonNamed(dialog(), "Turn on Full access");
    expect(dialog().textContent).toContain("runs a Production app");
    expect(turnOn()?.disabled).toBe(true);

    const input = dialog().querySelector("input");
    if (input === null) throw new Error("There is no field.");
    type(input, "another");
    expect(turnOn()?.disabled).toBe(true);
    type(input, APP.server.name);
    act(() => turnOn()?.click());
    expect(await bodySent(sent, PERMISSIONS)).toMatchObject({
      fullAccessConfirmation: { serverName: APP.server.name },
    });
  });

  it("says that no command waits for approval when Any command is Allowed", async () => {
    const { page } = await openTab(InstalledAppPermissionsTab, TEST_APP, {
      [EVERYWHERE]: ok(onServer(TEST_APP, "test")),
    });
    pickAnyCommand(page, "Allowed");
    press(page, "Save");
    await until(() => expect(dialog().textContent).toContain("None waits for your approval"));
  });

  it("asks nothing once it is on", async () => {
    const { page, sent } = await openTab(InstalledAppPermissionsTab, ON, {
      [PERMISSIONS]: ok(TURNED_OFF),
    });
    pickAnyCommand(page, "Off");
    press(page, "Save");
    expect(await bodySent(sent, PERMISSIONS)).toMatchObject({
      permissions: { "any-command": "off" },
    });
    await until(() => expect(dialog().textContent).toContain("Full access is off"));
    expect(dialog().textContent).toContain("sudo bash full-access-removal");
  });
});

describe("Turning Full access off", () => {
  it("shows its removal command though the app shows it off before the save is answered", async () => {
    const { answer, give } = heldAnswer();
    const { page, sent } = await openChangingTab(InstalledAppPermissionsTab, ON, TURNED_OFF, {
      [PERMISSIONS]: answer,
    });
    pickAnyCommand(page, "Off");
    press(page, "Save");
    await bodySent(sent, PERMISSIONS);

    press(page, THE_APP_CHANGES);
    give({ status: 200, body: TURNED_OFF });

    await until(() => expect(dialog().textContent).toContain("sudo bash full-access-removal"));
  });
});

describe("The Full access card", () => {
  it("shows the Server's command while it waits, and checks it", async () => {
    const check = `POST ${APP_PATH}/full-access/check`;
    const { page, sent } = await openTab(InstalledAppServerSetupTab, WAITING, { [check]: ok(ON) });
    expect(page.textContent).toContain("Full access waits for the Server");
    expect(page.textContent).toContain("sudo bash full-access-setup");
    expect(page.textContent).toContain("The Server needs sudo even if you sign in as root");
    press(page, "Check it");
    await bodySent(sent, check);
    await until(() =>
      expect(document.body.textContent).toContain("Full access is on, here and on the Server."),
    );
  });

  it("names what it reaches while on, with the last commands, and turns off", async () => {
    const turnOff = `DELETE ${APP_PATH}/full-access`;
    const { page, sent } = await openTab(InstalledAppServerSetupTab, ON, {
      [EVERYWHERE]: ok(onServer(ON, "test")),
      [turnOff]: ok(TURNED_OFF),
      [`GET ${APP_PATH}/record?show=any-command`]: recordOf([
        aStatusRun(1, { operation: "any-command", commandLine: "df -h", runAs: "root" }),
      ]),
    });
    await until(() => expect(page.textContent).toContain("Cafe's till included"));
    expect(page.textContent).toContain("Each waits for your approval.");
    await until(() => expect(page.textContent).toContain("df -h"));

    press(page, "Turn it off");
    await bodySent(sent, turnOff);
    await until(() => expect(dialog().textContent).toContain("sudo bash full-access-removal"));
  });
});

it("says on every other app whose Agents reach it", async () => {
  const reached: InstalledApp = {
    ...APP,
    reachedWithFullAccessBy: [
      { id: OTHER_ID, projectId: "cafe", projectName: "Cafe", name: "till" },
    ],
  };
  const { page } = await openTab(() => <ReachedNotes app={reached} />, reached);
  expect(page.textContent).toContain("Cafe, till has Full access to this Server");
});

it("shows why a command ran, and that it may still be running on the Server", async () => {
  const run = aStatusRun(2, {
    operation: "any-command",
    commandLine: "docker system prune",
    runAs: "root",
    ending: "not-known",
    reason: "It was stopped. It may still be running on the Server.",
    why: "The disk is full.",
    exitCode: null,
  });
  const { page } = await openTab(
    () => <RunDetails appId={APP_ID} app={ON} runId={run.id} onClose={() => undefined} />,
    ON,
    { [`GET ${APP_PATH}/record/${run.id}`]: ok({ ...run, output: "", cutBytes: 0 }) },
  );
  await until(() => expect(page.textContent).toContain("It may still be running on the Server."));
  expect(page.textContent).toContain("Why: The disk is full.");
});
