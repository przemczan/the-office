import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  until,
} from "../../../shell/page.fixtures.tsx";
import { InstalledAppsTile } from "../overview/installed-apps-tile.tsx";
import { PROJECT } from "../overview/overview.fixtures.ts";
import { InstalledAppCommandsTab } from "./commands-tab.tsx";
import { InstalledAppNote } from "./installed-app-note.tsx";
import { APP, APP_PATH, aStatusRun, openTab, summaryOf } from "./installed-apps.fixtures.tsx";
import { InstalledAppLogsTab } from "./logs-tab.tsx";
import { InstalledAppNotesTab } from "./notes-tab.tsx";
import { InstalledAppOverviewTab } from "./overview-tab.tsx";

vi.mock("../project-page.tsx", async () => {
  const fixtures = await import("../overview/overview.fixtures.ts");
  return { useOpenProject: () => fixtures.PROJECT };
});

vi.mock("../../../shell/conversation/proposal-card.tsx", () => ({
  ProposalCard: ({ proposal }: { readonly proposal: { readonly id: string } }) => (
    <div className="shown-proposal">{proposal.id}</div>
  ),
}));

afterEach(closePage);

const ok = (body: unknown) => () => ({ status: 200, body });

describe("An Installed app's Overview", () => {
  it("marks in the output what version and health were read from", async () => {
    const run = { ...aStatusRun(31), output: "active\nVersion: 1.4.2", cutBytes: 0 };
    const { page } = await openTab(InstalledAppOverviewTab, APP, {
      [`GET ${APP_PATH}/readings/status`]: ok({ run, failure: null }),
    });

    await until(() => expect(page.querySelectorAll("mark")).toHaveLength(2));
    expect([...page.querySelectorAll("mark")].map(({ textContent }) => textContent)).toEqual([
      "active",
      "1.4.2",
    ]);
    expect(page.textContent).toContain("Exit code 0");
    expect(page.textContent).toContain("line 2");
  });

  it("marks each text as a whole word, on the first line that shows it", async () => {
    const output = "active, not unhealthy\nVersion: 1.4.2\nhealthy\nhealthy";
    const run = { ...aStatusRun(31), output, cutBytes: 0 };
    const statusFields = { ...APP.statusFields, healthyTexts: ["active", "healthy"] };
    const { page } = await openTab(
      InstalledAppOverviewTab,
      { ...APP, statusFields },
      { [`GET ${APP_PATH}/readings/status`]: ok({ run, failure: null }) },
    );

    await until(() => expect(page.querySelectorAll("mark")).toHaveLength(3));
    const marked = page.querySelector('[aria-label="Status output"]')?.innerHTML;
    expect(marked).toContain("</mark>, not unhealthy\n");
    expect(marked).toContain('\n<mark class="is-good">healthy</mark>\nhealthy');
  });

  it("shows the Server's state instead of a health while it can't be reached", async () => {
    const run = { ...aStatusRun(31), output: "active\nVersion: 1.4.2", cutBytes: 0 };
    const server = {
      ...APP.server,
      state: "unreachable" as const,
      unreachableReason: "Nothing answers on port 22.",
    };
    const failure = { at: "2026-12-20T15:00:00.000Z", reason: "Nothing answers on port 22." };
    const { page } = await openTab(
      InstalledAppOverviewTab,
      { ...APP, server },
      { [`GET ${APP_PATH}/readings/status`]: ok({ run, failure }) },
    );

    await until(() => expect(page.querySelectorAll("mark")).toHaveLength(1));
    expect(page.textContent).toContain("Unreachable");
    expect(page.textContent).not.toContain("Healthy");
    expect(page.textContent).toContain("Nothing answers on port 22. What shows here is older.");
  });

  it("shows a new app its first steps instead", async () => {
    const { page } = await openTab(InstalledAppOverviewTab, {
      ...APP,
      status: null,
      setup: { ...APP.setup, state: "not-set-up" },
    });

    expect(page.textContent).toContain("Get it running");
    expect(page.querySelectorAll(".installed-app-steps .is-done")).toHaveLength(1);
  });
});

describe("An Installed app's Logs", () => {
  it("draws what the service hid as hidden", async () => {
    const run = {
      ...aStatusRun(31, { operation: "logs" }),
      output: "password=[hidden] and [secret MQTT]",
      cutBytes: 2048,
    };
    const app = { ...APP, commands: { ...APP.commands, logs: APP.commands.status } };
    const { page } = await openTab(InstalledAppLogsTab, app, {
      [`GET ${APP_PATH}/readings/logs`]: ok({ run, failure: null }),
    });

    await until(() => expect(page.querySelectorAll(".installed-app-masked")).toHaveLength(2));
    expect(page.textContent).toContain("2 KB before it was left out");
  });

  it("says why the newest logs weren't read, over the ones kept", async () => {
    const run = { ...aStatusRun(31, { operation: "logs" }), output: "started", cutBytes: 0 };
    const failure = {
      at: "2026-12-20T15:00:00.000Z",
      reason: "It ran past its time limit of 30 seconds.",
    };
    const app = { ...APP, commands: { ...APP.commands, logs: APP.commands.status } };
    const { page } = await openTab(InstalledAppLogsTab, app, {
      [`GET ${APP_PATH}/readings/logs`]: ok({ run, failure }),
    });

    await until(() => expect(page.textContent).toContain("The logs weren't read"));
    expect(page.textContent).toContain("time limit of 30 seconds. What shows here is older.");
    expect(page.textContent).toContain("started");
  });
});

const COMMANDS_PROPOSAL = "00000000-0000-4000-8000-000000000011";
const NOTES_PROPOSAL = "00000000-0000-4000-8000-000000000012";
const PROPOSE_COMMANDS = "propose_installed_app_commands";
const PROPOSE_NOTES = "propose_installed_app_notes";

const proposalFor = (id: string, action: string, appId: string) => ({
  id,
  threadId: "00000000-0000-4000-8000-000000000001",
  draftedBy: "devops",
  draftedAt: "2026-12-20T14:00:00.000Z",
  change: {
    kind: "office-action",
    action,
    title: "Change an Installed app",
    subject: { kind: "installed-app", id: appId, title: "home-server" },
    fields: [],
    fingerprint: "f",
    outOfDate: false,
  },
  status: { kind: "open" },
});

describe("The open Proposals of an Installed app", () => {
  it.each([
    ["commands", InstalledAppCommandsTab, COMMANDS_PROPOSAL],
    ["Notes", InstalledAppNotesTab, NOTES_PROPOSAL],
  ])("show on the tab of its %s, for this app alone", async (_, Tab, mine) => {
    const { page } = await openTab(Tab, APP, {
      "GET /api/proposals/open": ok([
        proposalFor(COMMANDS_PROPOSAL, PROPOSE_COMMANDS, APP.id),
        proposalFor(NOTES_PROPOSAL, PROPOSE_NOTES, APP.id),
        proposalFor("00000000-0000-4000-8000-000000000013", PROPOSE_COMMANDS, "another"),
        proposalFor("00000000-0000-4000-8000-000000000014", PROPOSE_NOTES, "another"),
      ]),
    });

    await until(() => expect(page.querySelectorAll(".shown-proposal")).toHaveLength(1));
    expect(page.querySelector(".shown-proposal")?.textContent).toBe(mine);
  });
});

describe("The note under an Installed app's head", () => {
  it("shows the first that holds: an unreachable Server before an outdated setup", async () => {
    const app = {
      ...APP,
      server: {
        ...APP.server,
        state: "unreachable" as const,
        unreachableReason: "Nothing answers on port 22.",
      },
      setup: { ...APP.setup, state: "out-of-date" as const, outOfDate: ["update" as const] },
    };
    const { page } = await openTab(() => <InstalledAppNote app={app} />, app);

    expect(page.textContent).toContain("home-server is Unreachable");
    expect(page.textContent).not.toContain("out of date");
    expect(buttonNamed(page, "Test the connection")).toBeDefined();
  });
});

describe("The Installed apps tile", () => {
  it("shows each app's last reading and has nothing read", async () => {
    const sent = stubService({
      "GET /api/projects/shop/installed-apps": ok({ apps: [summaryOf(APP)], removed: [] }),
    });
    const { page } = await openPage("/", { "/": () => <InstalledAppsTile project={PROJECT} /> });

    await until(() => expect(page.textContent).toContain("1.4.2 · read"));
    expect(page.textContent).toContain("Healthy");
    expect(sent.every(({ request }) => request.startsWith("GET "))).toBe(true);
  });
});
