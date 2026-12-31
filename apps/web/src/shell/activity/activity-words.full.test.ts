import type { ActivityItemKind } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { placeInLineWords } from "../device-state-words.ts";
import {
  actionRunItem,
  backgroundRunItem,
  ciRunItem,
  connectedDeviceItem,
  environmentCheckItem,
  failedTaskItem,
  INITIATIVE_ID,
  minutesAgo,
  NOW,
  OFF_BOARD_TASK_ID,
  offBoardTaskItem,
  sessionOf,
  TASK_ID,
  testInstanceItem,
} from "./activity.fixtures.ts";
import {
  ACTIVITY_GROUPS,
  activityPlaceOf,
  detailWords,
  groupedActivity,
  inStateWords,
  kindWords,
  placeOfSubject,
  spanWords,
  stateWords,
} from "./activity-words.ts";

const EVERY_KIND: readonly ActivityItemKind[] = [
  "stopped-task",
  "failed-task",
  "test-instance",
  "action-run",
  "background-run",
  "ci-run",
  "environment-check",
  "onboarding",
  "run-environment-set-up",
  "connected-device",
];

describe("Activity's groups", () => {
  it("are the seven of the page, in its order, each kind in exactly one", () => {
    expect(ACTIVITY_GROUPS.map(({ title }) => title)).toEqual([
      "Test instances",
      "Action runs",
      "Background runs",
      "CI runs",
      "Off-board Tasks and environment checks",
      "Connected devices",
      "Stalled Tasks",
    ]);
    const kinds = ACTIVITY_GROUPS.flatMap((group) => group.kinds);
    expect(kinds.toSorted()).toEqual(EVERY_KIND.toSorted());
  });

  it("leave out a group with no items, and list the newest first", () => {
    const older = testInstanceItem({ id: "older", since: minutesAgo(60) });
    const newer = testInstanceItem({ id: "newer", since: minutesAgo(5) });

    const groups = groupedActivity([older, environmentCheckItem(), newer]);

    expect(groups.map(({ group }) => group.title)).toEqual([
      "Test instances",
      "Off-board Tasks and environment checks",
    ]);
    expect(groups[0]?.items.map(({ id }) => id)).toEqual(["newer", "older"]);
  });
});

describe("an Activity item's words", () => {
  it("say its state as its badge does", () => {
    expect(stateWords(offBoardTaskItem({ state: "waiting-on-you" }))).toEqual({
      label: "Waiting on you",
      tone: "warning",
    });
    expect(stateWords(ciRunItem({ status: "succeeded" }))).toEqual({
      label: "Succeeded",
      tone: "success",
    });
    expect(stateWords(environmentCheckItem({ state: "running" }))).toEqual({
      label: "Checking",
      tone: "info",
    });
    expect(stateWords(failedTaskItem()).label).toBe("Failed");
  });

  it("say how long it has been in its state, in whole days from a day on", () => {
    expect(inStateWords(offBoardTaskItem(), NOW)).toBe("Running for 8 min");
    expect(inStateWords(environmentCheckItem(), NOW)).toBe("Checking for 2h 10 min");
    expect(inStateWords(failedTaskItem(), NOW)).toBe("Failed for 2 days");
    expect(spanWords(24 * 60 * 60_000)).toBe("1 day");
    expect(spanWords(-5_000)).toBe("<1 min");
  });

  it("add the Stage a stalled Task stopped in, and a test instance's branch", () => {
    expect(detailWords(failedTaskItem())).toBe("Failed in Tests");
    expect(detailWords(testInstanceItem())).toBe("office/add-a-filter");
    expect(detailWords(ciRunItem())).toBeUndefined();
  });
});

describe("an Android emulator's item", () => {
  it("is amber while Waiting for a turn, with its place under it", () => {
    const waiting = connectedDeviceItem();
    expect(stateWords(waiting)).toEqual({ label: "Waiting for a turn", tone: "warning" });
    expect(detailWords(waiting)).toBe("2nd in line");

    const connected = connectedDeviceItem({ state: "connected", turn: null });
    expect(stateWords(connected)).toEqual({ label: "Connected", tone: "success" });
    expect(detailWords(connected)).toBeUndefined();
  });

  it("words its place as an ordinal", () => {
    const places = [1, 2, 3, 4, 11, 12, 21].map((place) => placeInLineWords(place));
    expect(places).toEqual([
      "1st in line",
      "2nd in line",
      "3rd in line",
      "4th in line",
      "11th in line",
      "12th in line",
      "21st in line",
    ]);
  });
});

describe("an Off-board Task's item", () => {
  it("is listed with the environment checks, never in Stalled Tasks, whatever its state", () => {
    const failed = offBoardTaskItem({ state: "failed", stageName: "Verify" });
    const setUp = offBoardTaskItem({ kind: "run-environment-set-up", id: "set-up" });

    const groups = groupedActivity([failed, setUp, environmentCheckItem()]);

    expect(groups.map(({ group }) => group.title)).toEqual([
      "Off-board Tasks and environment checks",
    ]);
  });

  it("names its kind and says its state, Running at a desk", () => {
    expect(kindWords(offBoardTaskItem())).toBe("Onboarding run");
    expect(kindWords(offBoardTaskItem({ kind: "run-environment-set-up" }))).toBe(
      "Run environment set-up",
    );
    expect(kindWords(ciRunItem())).toBeUndefined();
    expect(inStateWords(offBoardTaskItem(), NOW)).toBe("Running for 8 min");
    expect(stateWords(offBoardTaskItem({ state: "failed" }))).toEqual({
      label: "Failed",
      tone: "danger",
    });
    expect(stateWords(offBoardTaskItem({ state: "queued" })).label).toBe("Queued");
  });

  it("adds its Stage and tokens, or its place in the queue while queued", () => {
    expect(detailWords(offBoardTaskItem())).toBe("Onboard · 212k tokens");
    expect(detailWords(offBoardTaskItem({ stageName: "Verify", tokens: 1_400_000 }))).toBe(
      "Verify · 1.4M tokens",
    );
    expect(
      detailWords(
        offBoardTaskItem({
          state: "queued",
          stageName: null,
          tokens: 0,
          queued: { place: 1, shortReasons: ["Project limit reached (1)"] },
        }),
      ),
    ).toBe("Place 1 · Project limit reached (1)");
  });

  it("leads to its Task's page", () => {
    expect(activityPlaceOf(offBoardTaskItem({ kind: "run-environment-set-up" }))).toEqual({
      kind: "task",
      taskId: OFF_BOARD_TASK_ID,
    });
  });
});

describe("where an Activity item leads", () => {
  it("is its Task, for a stalled Task", () => {
    expect(activityPlaceOf(failedTaskItem())).toEqual({ kind: "task", taskId: TASK_ID });
  });

  it("is its Task's Devices tab, for a Connected device", () => {
    expect(activityPlaceOf(connectedDeviceItem())).toEqual({
      kind: "task",
      taskId: TASK_ID,
      recordTab: "devices",
    });
  });

  it("is a test instance's Initiative, else its Project's test targets", () => {
    expect(activityPlaceOf(testInstanceItem({ initiativeId: INITIATIVE_ID }))).toEqual({
      kind: "initiative",
      initiativeId: INITIATIVE_ID,
    });
    expect(activityPlaceOf(testInstanceItem())).toEqual({ kind: "test-targets", projectId: "p1" });
  });

  it("is an Action run's Action in its Project's Actions, Running, naming who started it", () => {
    expect(activityPlaceOf(actionRunItem())).toEqual({
      kind: "actions",
      projectId: "p1",
      actionKey: "build-web",
    });
    expect(stateWords(actionRunItem())).toEqual({ label: "Running", tone: "info" });
    expect(detailWords(actionRunItem())).toBe("main · started by Ann Lee");
  });

  it("is the tool of a background run, Running", () => {
    const run = backgroundRunItem();
    expect(activityPlaceOf(run)).toEqual({ kind: "shelf-tool", toolId: run.toolId });
    expect(stateWords(run)).toEqual({ label: "Running", tone: "info" });
  });

  it("is Work › CI runs with the run's page, and the Project's environment for a check", () => {
    expect(activityPlaceOf(ciRunItem())).toEqual({
      kind: "ci-runs",
      url: "https://github.com/acme/app/actions/runs/118",
    });
    expect(activityPlaceOf(environmentCheckItem())).toEqual({
      kind: "environment",
      projectId: "p1",
    });
  });
});

const asking = (threadId: string, kind: "decision" | "consultant" | "reply") =>
  sessionOf({
    threadId,
    state: "waiting",
    waitingOn: { kind, question: "Which one?", decisionId: kind === "reply" ? null : "d-1" },
  });

describe("where a chat's activity leads", () => {
  const chat = { kind: "chat", threadId: "chat-1", roleKey: "planner", title: "A chat" } as const;
  it("opens at the Decision waiting on the user in the chat's own Thread", () => {
    expect(placeOfSubject(chat, [asking("chat-1", "decision")])).toMatchObject({
      kind: "chat",
      decisionId: "d-1",
    });
  });

  it("opens at the end when the Decision is a Consultant's, in another Thread, or there is none", () => {
    for (const sessions of [
      [asking("chat-1", "consultant")],
      [asking("consultation-1", "decision")],
      [asking("chat-1", "reply")],
      [],
    ]) {
      expect(placeOfSubject(chat, sessions)).toMatchObject({ kind: "chat", decisionId: undefined });
    }
  });
});
