import type { Duty, Notification, Project, Role } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import {
  aboutLine,
  blinkingTabTitle,
  notificationLineOf,
  personOf,
  serviceDown,
  tabTitle,
  linkOf,
  targetOf,
} from "./notification-words.ts";
import { namedTimeWords } from "../time.ts";

const TASK_ID = "6820f3e0-132c-414a-9d26-ed497c7ea9bf";

describe("targetOf", () => {
  it("opens the Task or Initiative a Notification is about, and Now for the Office", () => {
    expect(
      targetOf({
        pointsTo: { kind: "decision", decisionId: TASK_ID, taskId: TASK_ID },
        roleKey: "developer",
      }),
    ).toEqual({ to: "/tasks/$taskId", params: { taskId: TASK_ID } });
    expect(
      targetOf({ pointsTo: { kind: "initiative", initiativeId: TASK_ID }, roleKey: null }),
    ).toEqual({ to: "/work/initiatives/$initiativeId", params: { initiativeId: TASK_ID } });
    expect(targetOf({ pointsTo: { kind: "office" }, roleKey: null })).toEqual({ to: "/now" });
    expect(targetOf({ pointsTo: { kind: "stand-in-choice" }, roleKey: null })).toEqual({
      to: "/now",
    });
  });

  it("opens an Initiative's Thread at its Decision when the pointer names them", () => {
    const decisionId = "0b6a4f1e-6a55-4c1c-9d51-2f0d5a1c7e10";
    const threadId = "1c7b5a2f-7b66-4d2d-8e62-3a1e6b2d8f21";
    expect(
      targetOf({
        pointsTo: { kind: "initiative", initiativeId: TASK_ID, threadId, decisionId },
        roleKey: "planner",
      }),
    ).toEqual({
      to: "/work/initiatives/$initiativeId",
      params: { initiativeId: TASK_ID },
      search: { initiativeThread: threadId, decision: decisionId },
    });
    expect(
      targetOf({
        pointsTo: { kind: "initiative", initiativeId: TASK_ID, threadId },
        roleKey: null,
      }),
    ).toEqual({
      to: "/work/initiatives/$initiativeId",
      params: { initiativeId: TASK_ID },
      search: { initiativeThread: threadId },
    });
  });

  it("opens a test instance's row on its Initiative, or on its Project's Test targets", () => {
    const instanceId = "2d8c6b3a-8c77-4e3e-9f73-4b2f7c3e9a32";
    expect(
      targetOf({
        pointsTo: {
          kind: "test-instance",
          instanceId,
          projectId: "billing",
          initiativeId: TASK_ID,
        },
        roleKey: null,
      }),
    ).toEqual({
      to: "/work/initiatives/$initiativeId",
      params: { initiativeId: TASK_ID },
      search: { testInstance: instanceId },
    });
    expect(
      targetOf({
        pointsTo: { kind: "test-instance", instanceId, projectId: "billing" },
        roleKey: null,
      }),
    ).toEqual({
      to: "/projects/$projectId/test-targets",
      params: { projectId: "billing" },
      search: { testInstance: instanceId },
    });
  });

  it("opens a Files space at its root", () => {
    const filesSpaceId = "6f1c2a3b-4d5e-4f60-8a71-9b2c3d4e5f60";
    expect(
      targetOf({ pointsTo: { kind: "files-space", filesSpaceId }, roleKey: "receptionist" }),
    ).toEqual({
      to: "/files-spaces/$filesSpaceId",
      params: { filesSpaceId },
    });
  });

  it("opens a Decision in a Thread a tool started in the person's chat", () => {
    const [threadId, decisionId] = [crypto.randomUUID(), crypto.randomUUID()];
    const pointsTo = { kind: "tool-thread", roleKey: "cto", threadId, decisionId } as const;
    expect(targetOf({ pointsTo, roleKey: "cto" })).toEqual({
      to: "/now",
      search: { chat: "cto", thread: threadId },
    });
  });

  it("opens a Shelf tool at its record", () => {
    const toolId = "7a1c2a3b-4d5e-4f60-8a71-9b2c3d4e5f60";
    expect(targetOf({ pointsTo: { kind: "shelf-tool", toolId }, roleKey: "receptionist" })).toEqual(
      { to: "/tools/$toolId/record", params: { toolId } },
    );
  });

  it("opens the record a tool's own Notification names, and else the tool", () => {
    const tool = {
      id: "7a1c2a3b-4d5e-4f60-8a71-9b2c3d4e5f60",
      name: "Release radar",
      icon: "radar",
      colour: "teal",
    } as const;
    const id = "3f2a1b0c-4d5e-4f6a-8b7c-9d0e1f2a3b4c";
    const targetFor = (
      opens: Extract<Notification["pointsTo"], { kind: "tool-message" }>["opens"],
    ): ReturnType<typeof targetOf> =>
      targetOf({ pointsTo: { kind: "tool-message", tool, opens }, roleKey: null });

    expect(targetFor({ kind: "task", id })).toEqual({
      to: "/tasks/$taskId",
      params: { taskId: id },
    });
    expect(targetFor({ kind: "idea", id })).toEqual({ to: "/work/ideas", search: { idea: id } });
    expect(targetFor({ kind: "initiative", id })).toEqual({
      to: "/work/initiatives/$initiativeId",
      params: { initiativeId: id },
    });
    expect(targetFor({ kind: "tool" })).toEqual({
      to: "/tools/$toolId",
      params: { toolId: tool.id },
    });
  });

  it("opens an Action run's log in its Action's History", () => {
    const runId = "4e9d7c4b-9d88-4f4f-8a84-5c3a8d4f0b43";
    expect(
      targetOf({
        pointsTo: { kind: "action-run", runId, projectId: "billing", actionKey: "release" },
        roleKey: null,
      }),
    ).toEqual({
      to: "/projects/$projectId/actions/$actionKey",
      params: { projectId: "billing", actionKey: "release" },
      search: { run: runId },
    });
  });

  it("opens a Routine that couldn't start in its Project", () => {
    const routineId = "4e9d7c4b-9d88-4f4f-8a84-5c3a8d4f0b43";
    expect(
      targetOf({
        pointsTo: { kind: "routine", projectId: "billing", routineId },
        roleKey: null,
      }),
    ).toEqual({
      to: "/projects/$projectId/routines/$routineId",
      params: { projectId: "billing", routineId },
    });
  });

  it("opens an Experiment's page", () => {
    const experimentId = "4e9d7c4b-9d88-4f4f-8a84-5c3a8d4f0b43";
    expect(
      targetOf({
        pointsTo: { kind: "experiment", projectId: "billing", experimentId },
        roleKey: null,
      }),
    ).toEqual({ to: "/work/experiments/$experimentId", params: { experimentId } });
  });

  it("opens a failed CI run's Task, or CI runs without one, and links the run", () => {
    const taskId = "4e9d7c4b-9d88-4f4f-8a84-5c3a8d4f0b43";
    const run = { kind: "ci-run", projectId: "billing", url: "https://ci.test/41" } as const;

    expect(targetOf({ pointsTo: { ...run, taskId }, roleKey: null })).toEqual({
      to: "/tasks/$taskId",
      params: { taskId },
    });
    expect(targetOf({ pointsTo: run, roleKey: null })).toEqual({ to: "/work/ci" });
    expect(linkOf({ pointsTo: run })).toEqual({ label: "Open the CI run", url: run.url });
    expect(linkOf({ pointsTo: { kind: "task", taskId } })).toBeUndefined();
  });

  it("opens the chat of whoever speaks an Office kind over Now", () => {
    expect(targetOf({ pointsTo: { kind: "office" }, roleKey: "receptionist" })).toEqual({
      to: "/now",
      search: { chat: "receptionist" },
    });
  });
});

const ROLES = [
  { key: "caretaker", builtIn: true, letGoAt: null, card: { name: "Toby" } },
  { key: "receptionist", builtIn: false, letGoAt: null, card: { name: "Marta" } },
] as unknown as Role[];

/** Default person to talk to, held by the Role keyed `holder` or by nobody. */
function defaultPerson(holder: string | null): Duty[] {
  return [
    {
      key: "default-person-to-talk-to",
      label: "Default person to talk to",
      defaultRoleKey: "office-manager",
      set: true,
      roleKey: holder,
      holder: holder === null ? null : { roleKey: holder, name: "Marta", title: "Receptionist" },
      fallback: holder === null ? "caretaker" : null,
      jobSettings: {},
      jobSettingsToGive: holder === null ? null : {},
    },
  ];
}

describe("serviceDown", () => {
  it("comes from whoever holds Default person to talk to, whatever their Role's key", () => {
    expect(serviceDown(defaultPerson("receptionist"), ROLES, undefined)).toMatchObject({
      roleKey: "receptionist",
      line: "I lost touch with the service and am reconnecting.",
      channels: ["in-app", "desktop"],
    });
  });

  it("comes from the Caretaker while nobody holds it", () => {
    expect(serviceDown(defaultPerson(null), ROLES, undefined)).toMatchObject({
      roleKey: "caretaker",
      line: "I lost touch with the service and am reconnecting.",
    });
  });

  it("is in the UI's voice until the duties and the Roles were read", () => {
    expect(serviceDown(undefined, ROLES, undefined)).toMatchObject({
      roleKey: null,
      line: "The Office lost its service and is reconnecting.",
    });
    expect(serviceDown(defaultPerson("receptionist"), undefined, undefined).roleKey).toBeNull();
  });

  it("goes to the browser's channels the user's routing gives it, never the phone", () => {
    const off = { on: false, from: "office" };
    const on = { on: true, from: "office.down.service" };
    const routing = { "office.down.service": { "in-app": on, desktop: off, phone: on } };

    expect(serviceDown(undefined, undefined, routing).channels).toEqual(["in-app"]);
  });
});

describe("tabTitle", () => {
  it("counts Needs you in the tab's title", () => {
    expect(tabTitle(0)).toBe("The Office");
    expect(tabTitle(3)).toBe("(3) The Office");
  });
});

describe("blinkingTabTitle", () => {
  it("says how many need the user", () => {
    expect(blinkingTabTitle(1)).toBe("1 needs you");
    expect(blinkingTabTitle(3)).toBe("3 need you");
  });
});

describe("personOf", () => {
  it("is the person who speaks, and nobody when The Office does", () => {
    const roles = [{ key: "developer", card: { name: "Adam" } }] as unknown as Role[];

    expect(personOf({ roleKey: "developer" }, roles)).toEqual({
      roleKey: "developer",
      name: "Adam",
    });
    expect(personOf({ roleKey: null }, roles)).toBeUndefined();
  });
});

describe("aboutLine", () => {
  it("names the Task and its Project", () => {
    const projects = [{ id: "p1", name: "Billing" }] as unknown as Project[];

    expect(aboutLine({ title: "Add a filter", projectId: "p1" }, projects)).toBe(
      "Add a filter · Billing",
    );
    expect(aboutLine(undefined, projects)).toBeUndefined();
  });

  it("names the Project alone for a record with no title, as a test instance", () => {
    const projects = [{ id: "p1", name: "Billing" }] as unknown as Project[];

    expect(aboutLine({ projectId: "p1" }, projects)).toBe("Billing");
    expect(aboutLine({ projectId: "p2" }, projects)).toBeUndefined();
  });
});

describe("notificationLineOf", () => {
  // 16:10 UTC, 17:10 in Warsaw, on Tuesday 17 November 2026.
  const at = "2026-11-17T16:10:00.000Z";
  const line =
    "Claude Code's 5-hour window is used up until {time}. Tasks on it are paused and wait.";

  it("words the time a Notification names in the browser's time zone, by the clock on its day", () => {
    const sameDay = new Date("2026-11-17T08:00:00.000Z");
    expect(notificationLineOf(line, { at }, sameDay, "Europe/Warsaw")).toBe(
      "Claude Code's 5-hour window is used up until 17:10. Tasks on it are paused and wait.",
    );
    expect(notificationLineOf(line, { at }, sameDay, "UTC")).toContain("until 16:10.");
  });

  it("gives the day too when it is on another day there", () => {
    const dayBefore = new Date("2026-11-16T12:00:00.000Z");
    expect(namedTimeWords(at, dayBefore, "Europe/Warsaw")).toBe("Tue 17 Nov 17:10");
    // Past midnight in Tokyo, it is the next day there though the same in Warsaw.
    expect(namedTimeWords(at, new Date("2026-11-17T08:00:00.000Z"), "Asia/Tokyo")).toBe(
      "Wed 18 Nov 01:10",
    );
  });

  it("uses the browser's own time zone unless told another", () => {
    const local = new Date(at);
    const clock = `${String(local.getHours()).padStart(2, "0")}:${String(local.getMinutes()).padStart(2, "0")}`;
    expect(namedTimeWords(at, local)).toBe(clock);
  });

  it("shows a line naming no time as stored, as one raised before Notifications kept it", () => {
    expect(notificationLineOf("Claude Code used up until 14:20", {})).toBe(
      "Claude Code used up until 14:20",
    );
  });
});
