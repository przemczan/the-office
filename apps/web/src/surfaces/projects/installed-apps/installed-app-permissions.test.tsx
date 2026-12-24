import type { InstalledApp, InstalledAppPermissions, Role } from "@the-office/contracts";
import { act, useState, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NEVER_EVERYWHERE } from "../../../shell/authority.fixtures.ts";
import { buttonNamed, closePage, until } from "../../../shell/page.fixtures.tsx";
import { OpenInstalledAppContext } from "./installed-app-context.ts";
import { APP, APP_PATH, aStatusRun, bodySent, openTab, press } from "./installed-apps.fixtures.tsx";
import { InstalledAppOverviewTab } from "./overview-tab.tsx";
import { mattersMostWords } from "./permission-words.ts";
import { InstalledAppPermissionsTab } from "./permissions-tab.tsx";
import { RunDetails } from "./run-window.tsx";

/** The people, whole Roles having more than this page reads. */
const people = vi.hoisted(() => ({ hired: [] as readonly Role[] }));
vi.mock("../../../api/people.ts", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../../api/people.ts")>();
  const list = () => ({
    ...original.roleQueries.list(),
    queryFn: () => Promise.resolve([...people.hired]),
  });
  return { ...original, roleQueries: { ...original.roleQueries, list } };
});

afterEach(() => {
  closePage();
  people.hired = [];
});

const ok = (body: unknown) => () => ({ status: 200, body });

const LOOK_AND_APPROVED: InstalledAppPermissions = {
  status: "allowed",
  logs: "allowed",
  restart: "asked-first",
  "back-up": "asked-first",
  update: "asked-first",
  "any-command": "off",
};

function levelTile(page: HTMLElement, name: string): HTMLInputElement {
  const tile = [...page.querySelectorAll(".installed-app-levels label")].find(
    (label) => label.querySelector("b")?.textContent === name,
  );
  const radio = tile?.querySelector("input");
  if (!radio) throw new Error(`There is no level ${name}.`);
  return radio;
}

const levelPicked = (page: HTMLElement): string | null | undefined =>
  page.querySelector(".installed-app-levels label:has(input:checked) b")?.textContent;

function row(page: HTMLElement, operation: string): HTMLElement {
  const found = page.querySelector<HTMLElement>(
    `.installed-app-setting[aria-label="${operation}"]`,
  );
  if (found === null) throw new Error(`There is no row ${operation}.`);
  return found;
}

/** Picks a setting in an operation's row. */
function pick(page: HTMLElement, operation: string, setting: string): void {
  const segments = [...row(page, operation).querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  act(() => segments.find(({ textContent }) => textContent === setting)?.click());
}

const settings = (page: HTMLElement): (string | null | undefined)[] =>
  ["Status", "Logs", "Restart", "Back up", "Update", "Any command"].map(
    (operation) => row(page, operation).querySelector('[aria-selected="true"]')?.textContent,
  );

describe("An Installed app's permissions", () => {
  it("sets the rows by the level picked, and shows the level the rows fit, or Custom", async () => {
    const { page } = await openTab(InstalledAppPermissionsTab, APP);
    expect(levelPicked(page)).toBe("Nothing");
    expect(buttonNamed(page, "Save")?.disabled).toBe(true);

    act(() => levelTile(page, "Look and approved operations").click());
    expect(settings(page)).toEqual([
      "Allowed",
      "Allowed",
      "Asked first",
      "Asked first",
      "Asked first",
      "Off",
    ]);

    pick(page, "Restart", "Allowed");
    expect(levelPicked(page)).toBe("Look and approved operations");
    pick(page, "Logs", "Off");
    expect(levelPicked(page)).toBeUndefined();
    expect(page.textContent).toContain("These settings fit no level. They hold all the same.");

    press(page, "Discard");
    expect(levelPicked(page)).toBe("Nothing");
    expect(settings(page)).toEqual(["Off", "Off", "Off", "Off", "Off", "Off"]);
  });

  it("saves every row at once", async () => {
    const change = `PUT ${APP_PATH}/permissions`;
    const saved = { ...LOOK_AND_APPROVED, update: "off" };
    const { page, sent } = await openTab(InstalledAppPermissionsTab, APP, {
      [change]: ok({ ...APP, permissions: saved }),
    });
    act(() => levelTile(page, "Look and approved operations").click());
    pick(page, "Update", "Off");
    press(page, "Save");

    expect(await bodySent(sent, change)).toEqual({ permissions: saved });
    await until(() => expect(document.body.textContent).toContain("Permissions saved."));
  });

  it("says so when someone else saves them meanwhile, and follows theirs once discarded", async () => {
    const { page } = await openTab(SavedMeanwhile, APP);
    pick(page, "Status", "Allowed");
    expect(page.textContent).not.toContain("changed while you were editing");

    press(page, "Someone else saves");
    expect(page.textContent).toContain("Permissions changed while you were editing");
    expect(levelPicked(page)).toBeUndefined();

    press(page, "Discard");
    expect(levelPicked(page)).toBe("Look and approved operations");
    expect(page.textContent).not.toContain("changed while you were editing");
  });
});

/** The Permissions tab, with someone else who saves them. */
function SavedMeanwhile(): ReactNode {
  const [permissions, setPermissions] = useState(APP.permissions);
  return (
    <OpenInstalledAppContext value={{ ...APP, permissions }}>
      <InstalledAppPermissionsTab />
      <button onClick={() => setPermissions(LOOK_AND_APPROVED)}>Someone else saves</button>
    </OpenInstalledAppContext>
  );
}

function aPerson(
  key: string,
  name: string,
  authority: Role["card"]["authority"],
  more: Partial<Role> = {},
): Role {
  return {
    key,
    card: { name, title: "Developer", authority },
    presetAuthority: NEVER_EVERYWHERE,
    letGoAt: null,
    avatar: null,
    ...more,
  } as unknown as Role;
}

const ALLOWED = { kind: "allowed" } as const;

const PEOPLE: readonly Role[] = [
  aPerson("devops", "Dwight", { lookAtApps: ALLOWED, operateApps: ALLOWED }),
  aPerson("developer", "Jim", {
    lookAtApps: ALLOWED,
    operateApps: { kind: "consult", role: "devops" },
  }),
  aPerson("planner", "Angela", { lookAtApps: { kind: "ask-me" } }),
  aPerson("former", "Fred", {}, { letGoAt: "2026-10-01T10:00:00.000Z" }),
];

describe("What each person ends up with", () => {
  it("takes the stricter of the rows as they stand and each Role card", async () => {
    people.hired = PEOPLE;
    const { page } = await openTab(InstalledAppPermissionsTab, {
      ...APP,
      permissions: LOOK_AND_APPROVED,
    });
    const shown = (): (string | undefined)[][] =>
      [...page.querySelectorAll(".installed-app-ends-up tbody tr")].map((person) => [
        person.querySelector(".installed-app-choice > span")?.textContent ?? undefined,
        ...[...person.querySelectorAll(".installed-app-outcome")].map(
          ({ textContent }) => textContent,
        ),
      ]);
    await until(() => expect(shown()).toHaveLength(3));
    expect(shown()).toEqual([
      ["Dwight", "Runs", "Runs", "Asks you", "Asks you", "Asks you", "Refused"],
      ["Jim", "Runs", "Runs", "Asks you", "Asks you", "Asks you", "Refused"],
      ["Angela", "Asks you", "Asks you", "Refused", "Refused", "Refused", "Refused"],
    ]);

    pick(page, "Restart", "Allowed");
    pick(page, "Logs", "Off");
    expect(shown()).toEqual([
      ["Dwight", "Runs", "Refused", "Runs", "Asks you", "Asks you", "Refused"],
      ["Jim", "Runs", "Refused", "Asks Dwight", "Asks you", "Asks you", "Refused"],
      ["Angela", "Asks you", "Refused", "Refused", "Refused", "Refused", "Refused"],
    ]);
  });
});

/** Get it running's step for the permissions. */
function step(page: HTMLElement): Element | undefined {
  return [...page.querySelectorAll(".installed-app-steps > li")].find(({ textContent }) =>
    textContent?.includes("Choose what Agents may do"),
  );
}

describe("An Installed app's permissions elsewhere", () => {
  it("come to a level and its words on Overview", async () => {
    const permissions = { ...LOOK_AND_APPROVED, "back-up": "allowed" as const };
    const { page } = await openTab(InstalledAppOverviewTab, { ...APP, permissions });

    expect(page.textContent).toContain(
      "Look and approved operations. Status, Logs and Back up run. Restart and Update wait for your approval.",
    );
  });

  it("say in the list what is asked first, before what is Allowed", () => {
    expect(mattersMostWords(APP.permissions)).toBe("Agents don't see it");
    expect(mattersMostWords({ ...APP.permissions, status: "allowed" })).toBe("Status allowed");
    expect(mattersMostWords(LOOK_AND_APPROVED)).toBe("Restart, Back up and Update asked first");
  });

  it("are a step of Get it running, done once Agents may do something", async () => {
    const isNew: InstalledApp = { ...APP, status: null };
    const { page } = await openTab(InstalledAppOverviewTab, isNew);
    expect(step(page)?.className).not.toContain("is-done");
    expect(step(page)?.querySelector("a")?.textContent).toBe("Permissions");
    closePage();

    const set = await openTab(InstalledAppOverviewTab, {
      ...isNew,
      permissions: LOOK_AND_APPROVED,
    });
    expect(step(set.page)?.className).toContain("is-done");
    expect(step(set.page)?.textContent).toContain("Now Look and approved operations: ");
  });
});

describe("A run an Agent called", () => {
  const byJim = aStatusRun(20, {
    operation: "restart",
    by: {
      kind: "person",
      roleKey: "developer",
      name: "Jim",
      threadId: "9b8c7d6e-5f4a-4b3c-8d2e-1f0a9b8c7d6e",
      taskId: "6f1c2b3a-9d8e-4f7a-8b6c-5d4e3f2a1b0c",
      askedBy: null,
    },
  });
  const opened = (run: typeof byJim) =>
    openTab(() => <RunDetails appId={APP.id} runId={run.id} onClose={() => undefined} />, APP, {
      [`GET ${APP_PATH}/record/${run.id}`]: ok({ ...run, output: null, cutBytes: 0 }),
    });

  it("names the person who approved it and links its Task", async () => {
    const { page } = await opened({
      ...byJim,
      approvedBy: { kind: "person", roleKey: "devops", name: "Dwight" },
    });

    await until(() => expect(page.textContent).toContain("Jim, for a Task · approved by Dwight"));
    const link = [...page.querySelectorAll("a")].find(
      ({ textContent }) => textContent === "Open the Task",
    );
    expect(link?.getAttribute("href")).toContain("/tasks/6f1c2b3a-9d8e-4f7a-8b6c-5d4e3f2a1b0c");
  });

  it("says why one was refused, and never that it ran", async () => {
    const { page } = await opened({
      ...byJim,
      ending: "refused",
      reason: "Jim's Role card says Never.",
      exitCode: null,
      hasOutput: false,
    });

    await until(() => expect(page.textContent).toContain("Jim's Role card says Never."));
    expect(page.textContent).toContain("Refused");
    expect(page.textContent).not.toContain("Took");
    expect(page.textContent).not.toContain("Ran as");
  });
});
