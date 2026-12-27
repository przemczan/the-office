import { NOTIFICATION_TIME, timeMark } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { receivedOn } from "./delivery.js";
import { channelsOf, DEFAULT_ROUTING } from "./notification-kinds.js";
import {
  decisionWaiting,
  engineDown,
  filesSpaceFull,
  filesSpaceUnreachable,
  gateWaiting,
  handles,
  isKnownNotification,
  notificationOf,
  officeUpdated,
  officeUpdateFailed,
  samePointer,
  shelfToolBackgroundStopped,
  shelfToolCreateLimit,
  shelfToolTokenLimit,
  taskDone,
  taskFailed,
  taskNotStarted,
  taskPaused,
  taskPausedByUsageWindow,
  testInstanceBuilt,
  testInstanceInstalled,
  testInstanceFailed,
  testInstanceRunning,
  TIME,
  windowMove,
  windowNearlyUsed,
  windowReset,
  windowUsedUp,
  withTimeWorded,
  type NotificationDraft,
  type WindowReading,
  toolRequestWaiting,
} from "./notification.js";

const CLAUDE_CODE = { id: "claude-code", name: "Claude Code" };
const WORK_ACCOUNT = { id: "work-account", name: "Work account" };

const DOCS = { id: "6f1c2a3b-4d5e-4f60-8a71-9b2c3d4e5f60", name: "Docs" };
const ARCHIVE = { id: "0a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d", name: "Archive" };

const AT = new Date("2026-10-27T09:00:00Z");

const LINKED = {
  instanceId: "i1",
  projectId: "the-office",
  initiativeId: "n1",
  initiativeTitle: "Notes",
  branch: "initiative/notes",
  targetName: "Web app",
};
const UNLINKED = {
  ...LINKED,
  instanceId: "i2",
  initiativeId: undefined,
  initiativeTitle: undefined,
  branch: "feature/search",
};

/** Raised now, as a user on the default routing receives it. */
function raised(draft: NotificationDraft) {
  return receivedOn(notificationOf(draft, "n1", AT), channelsOf(draft.kind, DEFAULT_ROUTING));
}

/** What a Notification says: its kind, who speaks (null for The Office), and its line. */
function content(draft: NotificationDraft): (string | null)[] {
  return [draft.kind, draft.roleKey ?? null, draft.line];
}

describe("the Notifications' content", () => {
  it("gives each kind the person who speaks and one line, and The Office's kinds the UI's voice", () => {
    const question = { id: "d1", taskId: "t1", question: "Keep the query string?" };

    expect(
      [
        decisionWaiting({ ...question, roleKey: "developer" }),
        gateWaiting("t1", { key: "look", name: "Look" }, "developer"),
        taskDone("t1", "developer"),
        taskFailed("t1", "developer", { kind: "definition-of-done" }),
        taskPaused("t1", "developer", "pause"),
        taskPaused("t1", "developer", "stop"),
        taskNotStarted("t1", ["Office-wide limit reached (3)."]),
        windowNearlyUsed(CLAUDE_CODE, 90, undefined),
        windowReset(CLAUDE_CODE, undefined),
        engineDown(CLAUDE_CODE, "Claude Code didn't start.", undefined),
      ].map(content),
    ).toEqual([
      ["needs-you.decision", "developer", "I need your answer: Keep the query string?"],
      ["needs-you.gate", "developer", "My work is ready for your look at Look."],
      ["outcomes.task-done", "developer", "I finished the Task."],
      [
        "outcomes.task-failed",
        "developer",
        "I ran every Stage, but the Definition of Done isn't met.",
      ],
      ["outcomes.task-paused", "developer", "I paused at a safe point."],
      ["outcomes.task-paused", "developer", "I stopped where I was."],
      [
        "outcomes.task-not-started",
        null,
        "Auto mode couldn't start it: Office-wide limit reached (3).",
      ],
      ["office.window.nearly-used", null, "90% of Claude Code's 5-hour window is used."],
      ["office.window.reset", null, "Claude Code's 5-hour window reset."],
      ["office.down.engine", null, "Claude Code is down: Claude Code didn't start."],
    ]);
  });

  it("speaks in the UI's voice when the Task has no person yet", () => {
    expect([taskDone("t1", undefined).line, taskPaused("t1", undefined, "stop").line]).toEqual([
      "Done.",
      "Stopped.",
    ]);
  });

  it("lets the asker speak in the first person, and The Office in the UI's voice", () => {
    const question = { id: "d1", taskId: "t1", question: "Keep the query string?" };

    expect(decisionWaiting({ ...question, roleKey: "developer" })).toMatchObject({
      roleKey: "developer",
      line: "I need your answer: Keep the query string?",
    });
    expect(decisionWaiting({ ...question, roleKey: undefined })).toMatchObject({
      roleKey: undefined,
      line: "Keep the query string?",
    });
  });

  it("names the Stage that failed for good, and points at the Task", () => {
    expect(taskFailed("t1", "developer", { kind: "no-retries-left", stageName: "Tests" })).toEqual({
      kind: "outcomes.task-failed",
      roleKey: "developer",
      line: "Tests failed and I have no retries left.",
      shortLine: undefined,
      pointsTo: { kind: "task", taskId: "t1" },
    });
  });

  it("speaks of an engine's 5-hour window with no person while no Office Manager is hired", () => {
    expect(raised(windowNearlyUsed(WORK_ACCOUNT, 91.6, undefined))).toMatchObject({
      roleKey: undefined,
      line: "92% of Work account's 5-hour window is used.",
      pointsTo: { kind: "office", engineId: "work-account" },
      channels: ["in-app"],
    });
  });

  it("gives the Office kinds the Office Manager's first person once one is hired", () => {
    expect(
      [
        windowNearlyUsed(CLAUDE_CODE, 91.6, "office-manager"),
        windowReset(CLAUDE_CODE, "office-manager"),
        engineDown(CLAUDE_CODE, "Claude Code didn't start.", "office-manager"),
      ].map(content),
    ).toEqual([
      [
        "office.window.nearly-used",
        "office-manager",
        "We've used 92% of Claude Code's 5-hour window.",
      ],
      [
        "office.window.reset",
        "office-manager",
        "Claude Code's 5-hour window reset, so we have all of it again.",
      ],
      [
        "office.down.engine",
        "office-manager",
        "I can't reach Claude Code: Claude Code didn't start.",
      ],
    ]);
    expect(windowReset(CLAUDE_CODE, "office-manager").pointsTo).toEqual({
      kind: "office",
      engineId: "claude-code",
    });
  });

  it("gives the Office kinds a short line in nobody's voice, whoever speaks, and others none", () => {
    const usedUp = { window: "5-hour window", resetsAt: new Date(2026, 9, 27, 14, 20) };
    const shortLines = (defaultPerson: string | undefined) =>
      [
        windowNearlyUsed(CLAUDE_CODE, 91.4, defaultPerson),
        windowReset(CLAUDE_CODE, defaultPerson),
        windowUsedUp(CLAUDE_CODE, usedUp, defaultPerson),
        engineDown(WORK_ACCOUNT, "connection refused", defaultPerson),
        officeUpdated("1.8.0", defaultPerson),
        officeUpdateFailed("install", "1.7.2", defaultPerson),
        filesSpaceUnreachable(DOCS, "connect ECONNREFUSED", defaultPerson),
        filesSpaceFull(DOCS, defaultPerson),
      ].map(({ shortLine }) => shortLine);

    const expected = [
      "Claude Code: 91% of 5-hour window",
      "Claude Code's window reset",
      "Claude Code used up until {time}",
      "Work account is down",
      "Updated to 1.8.0",
      "Update failed, back on 1.7.2",
      "Docs can't be reached",
      "Docs is full",
    ];
    expect(shortLines("office-manager")).toEqual(expected);
    expect(shortLines(undefined)).toEqual(expected);
    expect(taskDone("t1", "developer").shortLine).toBeUndefined();
  });

  it("tells of a Files space Unreachable or full, in the first person or the UI's voice", () => {
    expect(
      [
        filesSpaceUnreachable(DOCS, "connect ECONNREFUSED", "office-manager"),
        filesSpaceFull(DOCS, "office-manager"),
        filesSpaceUnreachable(DOCS, "connect ECONNREFUSED", undefined),
        filesSpaceFull(DOCS, undefined),
      ].map(content),
    ).toEqual([
      [
        "office.files-space.unreachable",
        "office-manager",
        "I can't reach the Files space Docs: connect ECONNREFUSED",
      ],
      [
        "office.files-space.full",
        "office-manager",
        "The Files space Docs is full: its storage refused a write, so nothing more goes in until it has room.",
      ],
      [
        "office.files-space.unreachable",
        null,
        "The Files space Docs can't be reached: connect ECONNREFUSED",
      ],
      [
        "office.files-space.full",
        null,
        "The Files space Docs is full: its storage refused a write.",
      ],
    ]);
    expect(filesSpaceFull(DOCS, undefined).pointsTo).toEqual({
      kind: "files-space",
      filesSpaceId: DOCS.id,
    });
    expect(raised(filesSpaceUnreachable(DOCS, "refused", undefined)).channels).toEqual(["in-app"]);
  });

  it("tells of a tool at its limit, in the first person or the UI's voice, until it is opened", () => {
    const tool = { id: "tool-1", name: "Invoice splitter" };
    const draft = shelfToolCreateLimit(tool, 20, undefined);

    expect([shelfToolCreateLimit(tool, 20, "office-manager"), draft].map(content)).toEqual([
      [
        "office.shelf-tool.create-limit",
        "office-manager",
        "I'm refusing more from the tool Invoice splitter: it reached its limit of 20 Ideas and Tasks an hour.",
      ],
      [
        "office.shelf-tool.create-limit",
        null,
        "The tool Invoice splitter reached its limit of 20 Ideas and Tasks an hour. More are refused for now.",
      ],
    ]);
    expect(draft.shortLine).toBe("Invoice splitter reached its limit");
    expect(draft.pointsTo).toEqual({ kind: "shelf-tool", toolId: "tool-1" });
    expect(raised(draft).channels).toEqual(["in-app"]);
    expect(handles({ kind: "shelf-tool-opened", toolId: "tool-1" }, raised(draft))).toBe(true);
    expect(handles({ kind: "shelf-tool-opened", toolId: "tool-2" }, raised(draft))).toBe(false);
  });

  it("tells of a tool that used its tokens for today, until it is opened", () => {
    const tool = { id: "tool-1", name: "Morning report" };
    const draft = shelfToolTokenLimit(tool, 200_000, undefined);

    expect([shelfToolTokenLimit(tool, 200_000, "office-manager"), draft].map(content)).toEqual([
      [
        "office.shelf-tool.token-limit",
        "office-manager",
        "I'm holding back the tool Morning report: it used its 200,000 tokens for today. It asks and starts nothing more until 00:00.",
      ],
      [
        "office.shelf-tool.token-limit",
        null,
        "The tool Morning report used its 200,000 tokens for today. It asks and starts nothing more until 00:00.",
      ],
    ]);
    expect(handles({ kind: "shelf-tool-opened", toolId: "tool-1" }, raised(draft))).toBe(true);
  });

  it("tells why a tool's background part was stopped, until the tool is opened", () => {
    const tool = { id: "tool-1", name: "Release radar" };
    const failing = { why: "failing", runs: 5 } as const;
    const draft = shelfToolBackgroundStopped(tool, failing, undefined);

    expect(
      [
        shelfToolBackgroundStopped(tool, failing, "office-manager"),
        draft,
        shelfToolBackgroundStopped(tool, { why: "too-often", runs: 100 }, undefined),
      ].map(({ line }) => line),
    ).toEqual([
      "I stopped the background part of the tool Release radar: 5 runs failed in a row.",
      "The background part of the tool Release radar was stopped: 5 runs failed in a row.",
      "The background part of the tool Release radar was stopped: it ran 100 times within an hour.",
    ]);
    expect(draft.kind).toBe("office.shelf-tool.background-stopped");
    expect(draft.shortLine).toBe("Release radar's background part stopped");
    expect(handles({ kind: "shelf-tool-opened", toolId: "tool-1" }, raised(draft))).toBe(true);
  });

  it("tells what a tool asks to create, until that request ends and never by a look", () => {
    const request = { id: "request-1", toolId: "tool-1", toolName: "Advisory watch" };
    const task = toolRequestWaiting({ ...request, content: { record: "task" } }, "office-manager");
    const idea = toolRequestWaiting({ ...request, content: { record: "idea" } }, undefined);

    expect([task, idea].map(content)).toEqual([
      [
        "needs-you.tool-request",
        "office-manager",
        "The tool Advisory watch asks to create a Task, and waits for your answer.",
      ],
      [
        "needs-you.tool-request",
        null,
        "The tool Advisory watch asks to capture an Idea, and waits for your answer.",
      ],
    ]);
    expect(handles({ kind: "shelf-tool-opened", toolId: "tool-1" }, raised(task))).toBe(false);
    expect(handles({ kind: "tool-request-ended", requestId: "request-2" }, raised(task))).toBe(
      false,
    );
    expect(handles({ kind: "tool-request-ended", requestId: "request-1" }, raised(task))).toBe(
      true,
    );
  });

  it("tells a test instance's state in the UI's voice, naming its Initiative or its branch", () => {
    expect(
      [
        testInstanceRunning(LINKED),
        testInstanceBuilt({ ...LINKED, targetName: "Android app" }, ["app.apk"]),
        testInstanceFailed(UNLINKED, "Exited with code 1."),
        testInstanceInstalled({ ...UNLINKED, targetName: "Install on Pixel", branch: "main" }),
      ].map(content),
    ).toEqual([
      ["outcomes.test-instance.running", null, "Web app in Notes is Running."],
      ["outcomes.test-instance.built", null, "Android app in Notes is Built: app.apk."],
      [
        "outcomes.test-instance.failed",
        null,
        "Web app on feature/search failed: Exited with code 1.",
      ],
      ["outcomes.test-instance.installed", null, "Install on Pixel on main is Installed."],
    ]);
    expect(testInstanceRunning(LINKED).pointsTo).toEqual({
      kind: "test-instance",
      instanceId: "i1",
      projectId: "the-office",
      initiativeId: "n1",
    });
    expect(testInstanceRunning(UNLINKED).pointsTo).toEqual({
      kind: "test-instance",
      instanceId: "i2",
      projectId: "the-office",
    });
    expect(raised(testInstanceRunning(LINKED)).channels).toEqual(["in-app", "desktop"]);
  });

  it("goes to the channels its kind routes to", () => {
    expect(
      raised(gateWaiting("t1", { key: "look", name: "UI acceptance" }, "developer")),
    ).toMatchObject({
      line: "My work is ready for your look at UI acceptance.",
      channels: ["in-app", "desktop", "phone"],
    });
  });
});

describe("handles", () => {
  const decision = raised(
    decisionWaiting({ id: "d1", taskId: "t1", roleKey: undefined, question: "Raise the budget?" }),
  );
  const failed = raised(taskFailed("t1", undefined, { kind: "definition-of-done" }));
  const paused = raised(taskPaused("t1", undefined, "pause"));
  const gate = raised(gateWaiting("t1", { key: "look", name: "Look" }, undefined));

  it("clears a Decision and the failure it was about once the Decision is answered", () => {
    const answered = { kind: "decision-answered", decisionId: "d1", taskId: "t1" } as const;

    expect([decision, failed, paused, gate].map((one) => handles(answered, one))).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it("clears a Task's outcomes when the user opens the Task, and a pause when it resumes", () => {
    expect(handles({ kind: "task-opened", taskId: "t1" }, failed)).toBe(true);
    expect(handles({ kind: "task-opened", taskId: "t2" }, failed)).toBe(false);
    expect(handles({ kind: "task-resumed", taskId: "t1" }, paused)).toBe(true);
    expect(handles({ kind: "task-opened", taskId: "t1" }, decision)).toBe(false);
  });

  it("clears a Gate once the user acts at it", () => {
    expect(handles({ kind: "gate-acted", taskId: "t1" }, gate)).toBe(true);
  });

  it("clears an engine down once that engine answers again", () => {
    const down = raised(engineDown(CLAUDE_CODE, "Signed out.", undefined));
    const unnamed = { ...down, pointsTo: { kind: "office" } as const };

    expect(handles({ kind: "engine-answered", engineId: "claude-code" }, down)).toBe(true);
    expect(handles({ kind: "engine-answered", engineId: "work-account" }, down)).toBe(false);
    expect(handles({ kind: "engine-answered", engineId: "work-account" }, unnamed)).toBe(true);
  });

  it("clears every Notification about an engine once it is removed, and only those", () => {
    const down = raised(engineDown(CLAUDE_CODE, "Signed out.", undefined));
    const nearlyUsed = raised(windowNearlyUsed(CLAUDE_CODE, 92, undefined));
    const unnamed = { ...down, pointsTo: { kind: "office" } as const };

    expect(handles({ kind: "engine-removed", engineId: "claude-code" }, down)).toBe(true);
    expect(handles({ kind: "engine-removed", engineId: "claude-code" }, nearlyUsed)).toBe(true);
    expect(handles({ kind: "engine-removed", engineId: "work-account" }, down)).toBe(false);
    expect(handles({ kind: "engine-removed", engineId: "claude-code" }, unnamed)).toBe(false);
  });

  it("clears a Files space's Unreachable once a call answers, full once a write lands, both once removed", () => {
    const unreachable = raised(filesSpaceUnreachable(DOCS, "refused", undefined));
    const full = raised(filesSpaceFull(DOCS, undefined));
    const otherFull = raised(filesSpaceFull(ARCHIVE, undefined));
    const answered = { kind: "files-space-answered", filesSpaceId: DOCS.id } as const;
    const written = { kind: "files-space-written", filesSpaceId: DOCS.id } as const;
    const removed = { kind: "files-space-removed", filesSpaceId: DOCS.id } as const;

    expect([unreachable, full, otherFull].map((each) => handles(answered, each))).toEqual([
      true,
      false,
      false,
    ]);
    expect([unreachable, full, otherFull].map((each) => handles(written, each))).toEqual([
      false,
      true,
      false,
    ]);
    expect([unreachable, full, otherFull].map((each) => handles(removed, each))).toEqual([
      true,
      true,
      false,
    ]);
  });

  it("clears a test instance's Notification on the page it opens, or once the instance moves on", () => {
    const linked = raised(testInstanceRunning(LINKED));
    const unlinked = raised(testInstanceFailed(UNLINKED, "Exited with code 1."));

    expect(handles({ kind: "initiative-opened", initiativeId: "n1" }, linked)).toBe(true);
    expect(handles({ kind: "initiative-opened", initiativeId: "n2" }, linked)).toBe(false);
    expect(handles({ kind: "test-instances-opened", projectId: "the-office" }, unlinked)).toBe(
      true,
    );
    expect(handles({ kind: "test-instances-opened", projectId: "the-office" }, linked)).toBe(false);
    expect(handles({ kind: "test-instances-opened", projectId: "other" }, unlinked)).toBe(false);
    expect(handles({ kind: "test-instance-moved", instanceId: "i1" }, linked)).toBe(true);
    expect(handles({ kind: "test-instance-moved", instanceId: "i1" }, unlinked)).toBe(false);
  });

  it("clears only that engine's nearly used window when its window resets, and every one on Now", () => {
    const nearlyUsed = raised(windowNearlyUsed(CLAUDE_CODE, 92, undefined));
    const unnamed = { ...nearlyUsed, pointsTo: { kind: "office" } as const };

    expect(handles({ kind: "window-reset", engineId: "claude-code" }, nearlyUsed)).toBe(true);
    expect(handles({ kind: "window-reset", engineId: "work-account" }, nearlyUsed)).toBe(false);
    expect(handles({ kind: "window-reset", engineId: "work-account" }, unnamed)).toBe(true);
    expect(handles({ kind: "now-opened" }, nearlyUsed)).toBe(true);
  });
});

describe("windowMove", () => {
  const resetsAt = new Date("2026-10-27T14:00:00Z");
  const beforeReset = new Date("2026-10-27T12:00:00Z");
  const of = (percentUsed: number, at: Date | undefined = resetsAt): WindowReading => ({
    percentUsed,
    resetsAt: at,
  });

  it("is nearly used when the window crosses 90%", () => {
    expect(windowMove(of(85), of(90), beforeReset)).toBe("nearly-used");
    expect(windowMove(of(91), of(95), beforeReset)).toBeUndefined();
    expect(windowMove(of(20), of(40), beforeReset)).toBeUndefined();
    // The first reading since a restart.
    expect(windowMove(of(0, undefined), of(92), beforeReset)).toBe("nearly-used");
  });

  it("is no reset when the window reads lower before its reset time", () => {
    expect(windowMove(of(95), of(3), beforeReset)).toBeUndefined();
    expect(
      windowMove(of(95), of(3, new Date("2026-10-27T14:20:00Z")), beforeReset),
    ).toBeUndefined();
    expect(windowMove(of(95), of(0, undefined), beforeReset)).toBeUndefined();
    // Nor a crossing of nearly used, when it reads high again.
    expect(windowMove(of(80), of(92), beforeReset)).toBe("nearly-used");
    expect(windowMove(of(95, undefined), of(3), beforeReset)).toBeUndefined();
  });

  it("is a reset once a lower reading comes at or after the reset time", () => {
    expect(windowMove(of(95), of(3), resetsAt)).toBe("reset");
    expect(windowMove(of(95), of(0, undefined), new Date("2026-10-27T15:00:00Z"))).toBe("reset");
  });

  it("is a reset when the lower reading's window began at or after the last one's reset", () => {
    const nextWindow = new Date("2026-10-27T19:00:00Z");
    expect(windowMove(of(95), of(3, nextWindow), beforeReset)).toBe("reset");
    // Within a minute's rounding of it.
    const rounded = new Date(nextWindow.getTime() - 30_000);
    expect(windowMove(of(95), of(3, rounded), beforeReset)).toBe("reset");
    const tooEarly = new Date(nextWindow.getTime() - 2 * 60_000);
    expect(windowMove(of(95), of(3, tooEarly), beforeReset)).toBeUndefined();
  });

  it("counts a new window from nothing, so a high first reading in it is nearly used", () => {
    expect(windowMove(of(92), of(95, new Date("2026-10-27T19:00:00Z")), resetsAt)).toBe(
      "nearly-used",
    );
  });
});

describe("the time a Notification names", () => {
  const resetsAt = new Date(2026, 10, 17, 17, 10);
  const usedUp = windowUsedUp(CLAUDE_CODE, { window: "5-hour window", resetsAt }, undefined);

  it("keeps the instant, with a placeholder in its lines for each reader to word", () => {
    expect(TIME).toBe(NOTIFICATION_TIME);
    expect(usedUp).toMatchObject({
      line: "Claude Code's 5-hour window is used up until {time}. Tasks on it are paused and wait.",
      shortLine: "Claude Code used up until {time}",
      at: resetsAt,
    });
    expect(raised(usedUp).at).toEqual(resetsAt);
    expect(
      taskPausedByUsageWindow("t1", "developer", {
        engineName: "Claude Code",
        window: "5-hour window",
        resetsAt,
      }),
    ).toMatchObject({
      line: "I paused: Claude Code's 5-hour window is used up. I'll go on at {time}.",
      at: resetsAt,
    });
    expect(raised(taskDone("t1", undefined)).at).toBeUndefined();
  });

  it("is worded in the service's time zone for a channel with no browser, with the day on another", () => {
    expect(withTimeWorded(raised(usedUp), new Date(2026, 10, 17, 9, 0))).toMatchObject({
      line: "Claude Code's 5-hour window is used up until 17:10. Tasks on it are paused and wait.",
      shortLine: "Claude Code used up until 17:10",
    });
    expect(withTimeWorded(raised(usedUp), new Date(2026, 10, 16, 9, 0)).shortLine).toBe(
      "Claude Code used up until Tue 17 Nov 17:10",
    );
    const done = raised(taskDone("t1", undefined));
    expect(withTimeWorded(done, new Date())).toBe(done);
  });

  it("words the time marks of a line in the service's time zone too", () => {
    const reset = new Date(2026, 10, 17, 17, 10);
    const marked = {
      line: `Queued: it resets ${timeMark(reset, "sentence")}.`,
      shortLine: `resets ${timeMark(reset, "short")}`,
      at: undefined,
    };
    expect(withTimeWorded(marked, new Date(2026, 10, 17, 9, 0))).toEqual({
      line: "Queued: it resets at 17:10.",
      shortLine: "resets 17:10",
      at: undefined,
    });
    expect(withTimeWorded(marked, new Date(2026, 10, 16, 9, 0))).toEqual({
      line: "Queued: it resets on Tue 17 Nov at 17:10.",
      shortLine: "resets Tue 17 Nov 17:10",
      at: undefined,
    });
  });

  it("words the time and the time marks in a given time zone, and decides the day there", () => {
    const resetsAtInstant = new Date("2026-11-17T17:10:00Z");
    const marked = {
      line: `Resets ${timeMark(resetsAtInstant, "sentence")}, ${TIME}.`,
      shortLine: `resets ${timeMark(resetsAtInstant, "short")}`,
      at: resetsAtInstant,
    };
    // 02:10 on the 18th in Tokyo, though it is still the 17th at the service's UTC.
    const tokyoEvening = new Date("2026-11-17T12:00:00Z");
    expect(withTimeWorded(marked, tokyoEvening, "Asia/Tokyo")).toEqual({
      line: "Resets on Wed 18 Nov at 02:10, Wed 18 Nov 02:10.",
      shortLine: "resets Wed 18 Nov 02:10",
      at: resetsAtInstant,
    });
    // The same day in Tokyo: no day named.
    expect(withTimeWorded(marked, new Date("2026-11-17T16:30:00Z"), "Asia/Tokyo")).toMatchObject({
      line: "Resets at 02:10, 02:10.",
      shortLine: "resets 02:10",
    });
  });
});

describe("isKnownNotification", () => {
  it("knows the Files space's kinds and pointer, and leaves out a kind or pointer it doesn't know", () => {
    expect(isKnownNotification("office.files-space.unreachable", { kind: "files-space" })).toBe(
      true,
    );
    expect(isKnownNotification("office.files-space.full", { kind: "files-space" })).toBe(true);
    expect(isKnownNotification("office.files-space.gone", { kind: "files-space" })).toBe(false);
    expect(isKnownNotification("office.files-space.full", { kind: "files-space-folder" })).toBe(
      false,
    );
  });
});

describe("samePointer", () => {
  it("compares the kind and what it points to, whatever the order of its fields", () => {
    const one = decisionWaiting({ id: "d1", taskId: "t1", roleKey: undefined, question: "?" });
    const reordered = {
      ...one,
      pointsTo: { taskId: "t1", decisionId: "d1", kind: "decision" as const },
    };

    expect(samePointer(one, reordered)).toBe(true);
    expect(samePointer(one, { ...one, kind: "needs-you.gate" })).toBe(false);
  });

  it("keeps each engine's down apart", () => {
    const down = engineDown(CLAUDE_CODE, "Signed out.", undefined);
    const other = engineDown(
      { id: "work-account", name: "Work account" },
      "Signed out.",
      undefined,
    );

    expect(down.pointsTo).toEqual({ kind: "office", engineId: "claude-code" });
    expect(samePointer(down, other)).toBe(false);
    expect(samePointer(down, engineDown(CLAUDE_CODE, "Gone.", "office-manager"))).toBe(true);
  });
});
