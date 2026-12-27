import type { ShelfTool, ShelfToolSchedule } from "@the-office/contracts";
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
} from "../../shell/page.fixtures.tsx";
import { AccessTab } from "./access-tab.tsx";
import { tabOf } from "./open-tool.fixtures.tsx";
import { ReviewInAddress } from "./review-dialog.tsx";
import { TOOL, TOOL_ID, toolVersion } from "./tool-shelf.fixtures.ts";

afterEach(closePage);

const PATH = `/api/shelf-tools/${TOOL_ID}`;
const SET = `PUT ${PATH}/schedule`;
const ACCESS = { key: "run-on-schedule", reason: "To be ready by the morning." } as const;
const EVENTS = { key: "run-in-background", reason: "To tick off what is Done." } as const;
const MORNING: ShelfToolSchedule = {
  kind: "times-of-day",
  times: ["06:00"],
  weekdays: [1, 2, 3, 4, 5, 6, 7],
};
const EVENINGS: ShelfToolSchedule = { ...MORNING, times: ["18:00"], weekdays: [1, 2] };

/** Runs at times of its users' own, with nothing else to set it off. */
const SCHEDULED: ShelfTool = {
  ...TOOL,
  backgroundState: "on",
  background: { events: [], stopped: null, waitsWhy: null },
  schedule: {
    times: EVENINGS,
    suggested: MORNING,
    nextDueAt: new Date(new Date().setHours(23, 59, 0, 0)).toISOString(),
    timeZone: "Europe/Warsaw",
  },
  access: [
    {
      ...ACCESS,
      setting: "allowed",
      projects: null,
      installedApps: null,
      people: null,
      givenBy: null,
    },
  ],
};
/** Version 2 waits and suggests other times. */
const suggesting = (tool: ShelfTool, times: ShelfToolSchedule): ShelfTool => ({
  ...tool,
  waitingVersion: 2,
  versions: [
    { ...toolVersion(2), asksFor: [ACCESS], suggestedSchedule: times },
    ...tool.versions.filter(({ number }) => number === 1),
  ],
});
const ok = (body: unknown) => () => ({ status: 200, body });

async function opened(tool: ShelfTool, answers: Answers = {}, address = "/") {
  const sent = stubService(answers);
  const shown = (
    <>
      <AccessTab />
      <ReviewInAddress />
    </>
  );
  const { page } = await openPage(address, { "/": tabOf(tool, shown) });
  return { page, changes: () => sent.filter(({ request }) => !request.startsWith("GET")) };
}

async function press(scope: ParentNode, name: string): Promise<void> {
  await until(() => expect(buttonNamed(scope, name)?.disabled).toBe(false));
  await act(async () => buttonNamed(scope, name)?.click());
}

function fill(field: HTMLInputElement | HTMLSelectElement | null, value: string): void {
  if (!field) throw new Error("The field isn't there.");
  const kind = field instanceof HTMLInputElement ? HTMLInputElement : HTMLSelectElement;
  act(() => {
    Object.getOwnPropertyDescriptor(kind.prototype, "value")?.set?.call(field, value);
    field.dispatchEvent(
      new Event(field instanceof HTMLInputElement ? "input" : "change", { bubbles: true }),
    );
  });
}

async function addTime(scope: ParentNode, time: string): Promise<void> {
  if (!scope.querySelector('input[type="time"]')) await press(scope, "Add a time");
  fill(scope.querySelector('input[type="time"]'), time);
  await press(scope, "Add");
}

const times = (scope: ParentNode): string[] =>
  [...scope.querySelectorAll(".tool-schedule-time")].map(shownText);
const days = (scope: ParentNode): (string | null)[] =>
  [...scope.querySelectorAll('.tool-schedule-day[aria-pressed="true"]')].map((day) =>
    day.getAttribute("aria-label"),
  );
const alerts = (scope: ParentNode): (string | null)[] =>
  [...scope.querySelectorAll('.tool-schedule-problem[role="alert"]')].map(
    (alert) => alert.textContent,
  );
const review = (): HTMLElement => {
  const open = document.querySelector<HTMLElement>('[role="dialog"]');
  if (open === null) throw new Error("No review is open.");
  return open;
};

describe("the schedule on the Access tab", () => {
  it("shows its times, the office's clock and when it is next due, with no word of events", async () => {
    const { page } = await opened(SCHEDULED);
    expect(times(page)).toEqual(["18:00"]);
    expect(days(page)).toEqual(["Monday", "Tuesday"]);
    expect(shownText(page)).toContain(
      "On the office's clock, Europe/Warsaw. Next: today at 23:59.",
    );
    expect(shownText(page)).not.toContain("What sets it off");
    expect(shownText(page)).not.toContain("Runs in the background");
    expect(buttonNamed(page, "Save")).toBeUndefined();
  });

  it("shows no times while it is Off", async () => {
    const { page } = await opened({
      ...SCHEDULED,
      access: [
        {
          ...ACCESS,
          setting: "off",
          projects: null,
          installedApps: null,
          people: null,
          givenBy: null,
        },
      ],
    });
    expect(shownText(page)).toContain("Runs on a schedule");
    expect(page.querySelector(".tool-schedule")).toBeNull();
  });

  it("is beside what sets it off for a tool with both", async () => {
    const { page } = await opened({
      ...SCHEDULED,
      background: { events: ["task.done"], stopped: null, waitsWhy: null },
      access: [
        ...SCHEDULED.access,
        {
          ...EVENTS,
          setting: "allowed",
          projects: null,
          installedApps: null,
          people: null,
          givenBy: null,
        },
      ],
    });
    const rows = [...page.querySelectorAll(".tool-access")].map(shownText);
    const [scheduled] = rows.filter((row) => row.startsWith("Runs on a schedule"));
    const [onEvents] = rows.filter((row) => row.startsWith("Runs in the background"));
    expect(scheduled).toContain("On the office's clock");
    expect(scheduled).not.toContain("What sets it off");
    expect(onEvents).toContain("What sets it off: when a Task is Done.");
    expect(onEvents).not.toContain("On the office's clock");
  });

  it("saves several changes at once, and refuses a time too close to another", async () => {
    const { page, changes } = await opened(SCHEDULED, { [SET]: ok(SCHEDULED) });
    await addTime(page, "18:10");
    expect(alerts(page)).toEqual(["At least 15 minutes apart."]);
    expect(times(page)).toEqual(["18:00"]);
    await addTime(page, "06:30");
    expect(alerts(page)).toEqual([]);
    expect(times(page)).toEqual(["06:30", "18:00"]);
    expect(shownText(page)).not.toContain("Next:");

    await press(page, "Remove 18:00");
    await press(page, "Monday");
    await press(page, "Friday");
    expect(changes()).toEqual([]);
    await press(page, "Save");
    expect(changes()).toEqual([
      {
        request: SET,
        body: { schedule: { kind: "times-of-day", times: ["06:30"], weekdays: [2, 5] } },
      },
    ]);
  });

  it("isn't saved while a time typed isn't added", async () => {
    const { page } = await opened(SCHEDULED);
    await press(page, "Friday");
    await press(page, "Add a time");
    fill(page.querySelector('input[type="time"]'), "09:00");
    expect(buttonNamed(page, "Save")?.disabled).toBe(true);
    expect(buttonNamed(page, "Save")?.title).toBe("Add the time you typed, or clear it.");
    await press(page, "Add");
    expect(times(page)).toEqual(["09:00", "18:00"]);
    expect(buttonNamed(page, "Save")?.disabled).toBe(false);
  });

  it("isn't saved without a time or a day", async () => {
    const { page } = await opened(SCHEDULED);
    await press(page, "Remove 18:00");
    expect(alerts(page)).toEqual(["Add at least one time."]);
    expect(buttonNamed(page, "Save")?.disabled).toBe(true);
    await addTime(page, "18:00");
    await press(page, "Monday");
    await press(page, "Tuesday");
    expect(alerts(page)).toEqual(["Choose at least one day of the week."]);
    expect(buttonNamed(page, "Save")?.disabled).toBe(true);
  });

  it("runs every so often instead, and keeps the times while the user looks", async () => {
    const { page, changes } = await opened(SCHEDULED, { [SET]: ok(SCHEDULED) });
    await press(page, "Every so often");
    const often = page.querySelector("select");
    expect([...(often?.options ?? [])].map(({ text }) => text)).toEqual([
      "Every 15 minutes",
      "Every 30 minutes",
      "Every hour",
      ...[2, 3, 4, 6, 8, 12].map((hours) => `Every ${hours} hours`),
    ]);
    fill(often, "240");
    await press(page, "At times of day");
    expect(times(page)).toEqual(["18:00"]);
    await press(page, "Every so often");
    await press(page, "Save");
    expect(changes()).toEqual([
      { request: SET, body: { schedule: { kind: "every", minutes: 240 } } },
    ]);
  });

  it("takes the times the version suggests, and says why when they weren't saved", async () => {
    const { page, changes } = await opened(SCHEDULED, {
      [SET]: () => ({ status: 422, body: { message: "Stop sharing this tab first." } }),
    });
    expect(shownText(page)).toContain("Version 1 suggests every day at 06:00.");
    await press(page, "Use these times");
    expect(changes()).toEqual([{ request: SET, body: { schedule: MORNING } }]);
    await until(() => expect(shownText(page)).toContain("Its times weren't changed"));
    expect(shownText(page)).toContain("Stop sharing this tab first.");
    expect(times(page)).toEqual(["06:00"]);
    expect(buttonNamed(page, "Save")?.disabled).toBe(false);
  });

  it("has Start again for one stopped with no event to set it off", async () => {
    const { page } = await opened({
      ...SCHEDULED,
      backgroundState: "stopped",
      background: {
        events: [],
        stopped: { why: "failing", at: "2025-12-24T03:12:00.000Z" },
        waitsWhy: null,
      },
    });
    expect(shownText(page)).toContain("Its background part was stopped");
    expect(buttonNamed(page, "Start again")).toBeDefined();
  });
});

describe("the schedule in a review", () => {
  const USE = `POST ${PATH}/versions/2/use-reviewed`;
  const ASKS = suggesting(TOOL, MORNING);

  it("starts at the suggested times and gives them as the user changed them", async () => {
    const { changes } = await opened(
      ASKS,
      { [USE]: ok(ASKS), "GET /api/shared-tabs": ok({ sharedTabs: [] }) },
      "/?review=2",
    );
    expect(times(review())).toEqual(["06:00"]);
    expect(shownText(review())).toContain("On the office's clock.");
    expect(shownText(review())).not.toContain("suggests");
    await press(review(), "Remove 06:00");
    expect(buttonNamed(review(), "Allow 1 and use version 2")?.disabled).toBe(true);
    await addTime(review(), "07:00");
    expect(shownText(review())).toContain("Version 2 suggests every day at 06:00.");
    await press(review(), "Sunday");
    await press(review(), "Allow 1 and use version 2");
    expect(changes()).toEqual([
      {
        request: USE,
        body: {
          access: { "run-on-schedule": "allowed" },
          projects: {},
          schedule: { kind: "times-of-day", times: ["07:00"], weekdays: [1, 2, 3, 4, 5, 6] },
        },
      },
    ]);
  });

  it("holds the main button while a time typed isn't added, until its row is Off", async () => {
    await opened(ASKS, {}, "/?review=2");
    await press(review(), "Add a time");
    fill(review().querySelector('input[type="time"]'), "09:00");
    const main = "Allow 1 and use version 2";
    expect(buttonNamed(review(), main)?.disabled).toBe(true);
    expect(buttonNamed(review(), main)?.title).toBe("Add the time you typed, or clear it.");
    await press(review(), "Off");
    await until(() => expect(buttonNamed(review(), "Use version 2")?.disabled).toBe(false));
  });

  it("gives no times with its access at Off, or without what it asks for", async () => {
    const { changes } = await opened(ASKS, { [USE]: ok(ASKS) }, "/?review=2");
    await press(review(), "Off");
    expect(review().querySelector(".tool-schedule")).toBeNull();
    await press(review(), "Use version 2");
    expect(changes()).toEqual([
      { request: USE, body: { access: { "run-on-schedule": "off" }, projects: {} } },
    ]);
  });

  it("starts at the times the users set before, whatever the version suggests", async () => {
    const off = [
      {
        ...ACCESS,
        setting: "off",
        projects: null,
        installedApps: null,
        people: null,
        givenBy: null,
      },
    ] as const;
    const own = suggesting({ ...SCHEDULED, access: [...off] }, { kind: "every", minutes: 60 });
    await opened(own, {}, "/?review=2");
    expect(times(review())).toEqual(["18:00"]);
    expect(shownText(review())).toContain("On the office's clock, Europe/Warsaw.");
    await press(review(), "Use these times");
    expect(times(review())).toEqual([]);
    expect(review().querySelector("select")?.value).toBe("60");
  });
});
