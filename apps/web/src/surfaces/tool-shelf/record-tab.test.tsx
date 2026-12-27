import type {
  ShelfToolNotificationOpens,
  ShelfToolRecordAccess,
  ShelfToolRecordCreate,
  ShelfToolRecordFiles,
  ShelfToolRecordNotification,
  ShelfToolRecordQuestion,
  ShelfToolRecordSecret,
  ShelfToolRecordWorkChange,
} from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  until,
  type Answers,
} from "../../shell/page.fixtures.tsx";
import { tabOf, tell } from "./open-tool.fixtures.tsx";
import { ToolRecordTab } from "./record-tab.tsx";
import { CTO_ROLE, TOOL, TOOL_ID } from "./tool-shelf.fixtures.ts";

afterEach(() => {
  closePage();
  vi.restoreAllMocks();
});

const RECORD = `GET /api/shelf-tools/${TOOL_ID}/record`;
const TASK_ID = "7c1f2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f";

const entry = (number: number, over: Partial<ShelfToolRecordCreate>): ShelfToolRecordCreate => ({
  kind: "create",
  id: `0d8c7a4e-3f51-4a0e-8b57-6a2f1f0f9c0${number}`,
  record: "task",
  title: "Update vite",
  state: "created",
  recordId: null,
  version: 7,
  openedBy: "Ada",
  at: "2025-12-24T10:00:00",
  firstAt: "2025-12-24T10:00:00",
  times: 1,
  answered: null,
  refusal: null,
  ...over,
});
const at = (time: string) => ({
  at: new Date(time).toISOString(),
  firstAt: new Date(time).toISOString(),
});

const CREATED = entry(1, {
  recordId: TASK_ID,
  answered: { by: "Marta", at: new Date("2025-12-24T10:01:00").toISOString() },
  ...at("2025-12-24T10:00:00"),
});
const ASKED = entry(2, {
  record: "idea",
  title: "Watch zod",
  state: "asked",
  ...at("2025-12-24T09:00:00"),
});
const REFUSED = entry(3, {
  title: "",
  state: "refused",
  refusal: "This tool may not create Tasks.",
  times: 12,
  at: new Date("2025-12-23T09:40:00").toISOString(),
  firstAt: new Date("2025-12-23T09:05:00").toISOString(),
});
const DECLINED = entry(4, {
  state: "declined",
  answered: { by: "Marta", at: new Date("2025-12-22T10:01:00").toISOString() },
  ...at("2025-12-22T10:00:00"),
});

const FILES: ShelfToolRecordFiles = {
  kind: "files",
  id: "0d8c7a4e-3f51-4a0e-8b57-6a2f1f0f9c05",
  version: 7,
  openedBy: "Ada",
  files: { written: 3, moved: 0, deleted: 1 },
  at: new Date("2025-12-25T10:40:00").toISOString(),
  firstAt: new Date("2025-12-25T10:05:00").toISOString(),
};

const answersWith = (entries: () => readonly ShelfToolRecordCreate[]): Answers => ({
  [RECORD]: () => ({ status: 200, body: { entries: entries(), next: null } }),
});

const PAGES = {
  "/tools/$toolId/record": tabOf(TOOL, <ToolRecordTab />),
  "/tools/$toolId/record/$entryId": tabOf(TOOL, <ToolRecordTab />),
};
const openRecord = (entryId?: string) =>
  openPage(`/tools/${TOOL_ID}/record${entryId ? `/${entryId}` : ""}`, PAGES);
const open = (page: ParentNode): string =>
  page.querySelector(".tool-record-entry")?.textContent ?? "";

function onAPhone(): void {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: query.startsWith("(max-width"),
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
}

describe("the Record tab", () => {
  it("shows an access given, with who gave it and who asked them to", async () => {
    const access: ShelfToolRecordAccess = {
      kind: "access",
      id: "0d8c7a4e-3f51-4a0e-8b57-6a2f1f0f9c06",
      at: new Date("2025-12-24T10:00:00").toISOString(),
      givenBy: { roleKey: "cto", user: "Ann" },
      version: 7,
      allowedVersion: true,
      rows: [
        {
          key: "read-tasks",
          setting: "allowed",
          projects: { projects: ["one"], officeWide: false },
          installedApps: null,
          people: null,
        },
      ],
      sites: ["api.example.com"],
    };
    stubService({
      [RECORD]: () => ({ status: 200, body: { entries: [access], next: null } }),
      "GET /api/roles": () => ({
        status: 200,
        body: [CTO_ROLE],
      }),
    });
    const { page } = await openRecord();

    await until(() => expect(open(page)).toContain("Andy, asked by Ann"));
    expect(open(page)).toContain("Allowed version 7");
    expect(open(page)).toContain("api.example.com");
    expect(page.querySelector(".tool-record-item small")?.textContent).toMatch(
      /^By Andy, asked by Ann\. .+, api\.example\.com$/,
    );
  });

  it("lists what the tool created by day, the newest open beside it with a link to it", async () => {
    stubService(answersWith(() => [CREATED, ASKED, REFUSED, DECLINED]));
    const { page } = await openRecord();
    await until(() => expect(page.querySelectorAll(".tool-record-item")).toHaveLength(4));

    const days = [...page.querySelectorAll(".tool-record-list section")];
    expect(days.map((day) => day.querySelectorAll("li").length)).toEqual([2, 1, 1]);
    const lines = [...page.querySelectorAll(".tool-record-item")].map((item) => [
      item.querySelector("bdi")?.textContent,
      item.querySelector("small")?.textContent,
    ]);
    expect(lines).toEqual([
      ["Created the Task “Update vite”", "Allowed by Marta"],
      ["Asked to create the Idea “Watch zod”", "Not answered"],
      ["Refused: the Task with no title", "This tool may not create Tasks. 12 times."],
      ["Asked to create the Task “Update vite”", "Declined by Marta"],
    ]);
    expect(page.querySelector(`.tool-record-entry a[href="/tasks/${TASK_ID}"]`)?.textContent).toBe(
      "Update vite",
    );
    expect(open(page)).toContain("Marta allowed it");
    expect(open(page)).toContain("Ada");
  });

  it("opens the entry pressed, by its address, with why and how often it was refused", async () => {
    stubService(answersWith(() => [CREATED, REFUSED]));
    const { page, router } = await openRecord();
    await until(() => expect(page.querySelectorAll(".tool-record-item")).toHaveLength(2));
    await act(async () => page.querySelectorAll<HTMLElement>(".tool-record-item")[1]?.click());

    await until(() => expect(open(page)).toContain("This tool may not create Tasks."));
    expect(router.state.location.pathname).toBe(`/tools/${TOOL_ID}/record/${REFUSED.id}`);
    expect(open(page)).toMatch(/the last of 12 times since .*09:05/);
    expect(page.querySelector("[aria-current]")?.textContent).toContain("Refused");
  });

  it("says what an open tool changed in its folder, and since when", async () => {
    stubService({
      [RECORD]: () => ({ status: 200, body: { entries: [FILES], next: null } }),
    });
    const { page } = await openRecord();
    await until(() => expect(open(page)).toContain("Changed its files"));

    expect(page.querySelector(".tool-record-item small")?.textContent).toBe(
      "3 written, 1 deleted. Version 7, open by Ada",
    );
    expect(open(page)).toContain("3 written, 1 deleted");
    expect(open(page)).toMatch(/the last change since .*10:05/);
  });

  it("says which secret an open tool used, and for which site", async () => {
    const used: ShelfToolRecordSecret = {
      kind: "secret",
      id: "0d8c7a4e-3f51-4a0e-8b57-6a2f1f0f9c07",
      name: "Prices key",
      site: "api.example.com",
      version: 7,
      openedBy: "Ada",
      at: new Date("2025-12-25T10:40:00").toISOString(),
      firstAt: new Date("2025-12-25T10:05:00").toISOString(),
      times: 3,
    };
    stubService({ [RECORD]: () => ({ status: 200, body: { entries: [used], next: null } }) });
    const { page } = await openRecord();
    await until(() =>
      expect(open(page)).toContain("Used the secret Prices key for api.example.com"),
    );
    expect(open(page)).toMatch(/the last of 3 times since .*10:05/);
  });

  const by = { by: "Marta", at: new Date("2025-12-24T10:01:00").toISOString() };
  const threadId = "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";
  it.each<[Partial<ShelfToolRecordQuestion>, string, string, readonly string[]]>([
    [{ state: "asked" }, "Asked to put a question to Andy", "Not allowed yet", ["Not allowed yet"]],
    [
      { state: "declined", allowed: by },
      "Asked to put a question to Andy",
      "Declined by Marta",
      ["Marta declined it"],
    ],
    [
      { state: "answering", threadId, tokens: 1_200 },
      "Asked Andy",
      "Being answered",
      ["Andy is answering", "Open the Thread", "1,200"],
    ],
    [
      { state: "answered", threadId, allowed: by },
      "Asked Andy",
      "Answered",
      ["the tool got the answer", "Marta allowed it"],
    ],
    [{ state: "stopped", threadId }, "Asked Andy", "Stopped", ["the tool got no answer"]],
    [{ state: "failed" }, "Asked Andy", "Failed", ["Andy couldn't answer", "It is gone"]],
    [
      { state: "refused", refusal: "Nobody is picked yet.", times: 3 },
      "Refused: the question to Andy",
      "Nobody is picked yet. 3 times.",
      ["Nobody is picked yet.", "the last of 3 times"],
    ],
  ])("says where a question stands: %o", async (over, title, line, details) => {
    const asked: ShelfToolRecordQuestion = {
      kind: "question",
      id: "0d8c7a4e-3f51-4a0e-8b57-6a2f1f0f9c08",
      person: { roleKey: "cto", name: "Andy" },
      question: "Sum up the day.\nWhat is urgent?",
      state: "answered",
      threadId: null,
      tokens: 0,
      version: 7,
      openedBy: null,
      times: 1,
      allowed: null,
      refusal: null,
      ...at("2025-12-24T10:00:00"),
      ...over,
    };
    stubService({ [RECORD]: () => ({ status: 200, body: { entries: [asked], next: null } }) });
    const { page } = await openRecord();
    await until(() => expect(open(page)).toContain("What is urgent?"));
    const item = page.querySelector(".tool-record-item");
    expect(item?.querySelector("bdi")?.textContent).toContain(title);
    expect(item?.querySelector("bdi")?.textContent).toContain("“Sum up the day.…”");
    expect(item?.querySelector("small")?.textContent).toContain(line);
    for (const words of details) expect(open(page)).toContain(words);
  });

  const change = { title: { from: "Update vite", to: "Update vite to 7.2.5" } };
  it.each<[Partial<ShelfToolRecordWorkChange>, string, string, readonly string[]]>([
    [
      { state: "made", change },
      "Changed the Task “Update vite”",
      "Version 7, in the background",
      ["TitleBeforeUpdate viteAfterUpdate vite to 7.2.5"],
    ],
    [
      { state: "asked", change },
      "Asked to change the Task “Update vite”",
      "Not answered",
      ["As it would beUpdate vite to 7.2.5"],
    ],
    [
      { state: "declined", record: "drop", of: "idea", answered: by },
      "Asked to drop the Idea “Update vite”",
      "Declined by Marta",
      ["Marta declined it"],
    ],
    [
      { state: "made", record: "start", answered: by },
      "Started the Task “Update vite”",
      "Allowed by Marta",
      ["Marta allowed it"],
    ],
    [
      { state: "refused", record: "start", refusal: "It isn't Ready.", times: 3 },
      "Refused: starting the Task “Update vite”",
      "It isn't Ready. 3 times.",
      ["It isn't Ready.", "the last of 3 times"],
    ],
    [
      { state: "refused", title: null, recordId: "no-task", refusal: "There is none." },
      "Refused: changing a Task it can't reach",
      "There is none.",
      ["Taskno-task"],
    ],
  ])("says how a change of work went: %o", async (over, title, line, details) => {
    const changed: ShelfToolRecordWorkChange = {
      kind: "work-change",
      id: "0d8c7a4e-3f51-4a0e-8b57-6a2f1f0f9c10",
      record: "change",
      of: "task",
      recordId: TASK_ID,
      title: "Update vite",
      change: null,
      state: "made",
      version: 7,
      openedBy: null,
      times: 1,
      answered: null,
      refusal: null,
      ...at("2025-12-24T10:00:00"),
      ...over,
    };
    stubService({ [RECORD]: () => ({ status: 200, body: { entries: [changed], next: null } }) });
    const { page } = await openRecord();
    await until(() => expect(open(page)).toContain(title));
    const item = page.querySelector(".tool-record-item");
    expect(item?.querySelector("bdi")?.textContent).toBe(title);
    expect(item?.querySelector("small")?.textContent).toBe(line);
    expect(item?.hasAttribute("data-refused")).toBe(changed.state === "refused");
    for (const words of details) expect(open(page)).toContain(words);
    const link = page.querySelector(".tool-record-entry dd a")?.getAttribute("href");
    const address = changed.of === "task" ? `/tasks/${TASK_ID}` : `/work/ideas?idea=${TASK_ID}`;
    expect(link).toBe(changed.title === null ? undefined : address);
  });

  it("says that a refused question was empty", async () => {
    const empty: ShelfToolRecordQuestion = {
      kind: "question",
      id: "0d8c7a4e-3f51-4a0e-8b57-6a2f1f0f9c09",
      person: { roleKey: "cto", name: "Andy" },
      question: " ",
      state: "refused",
      threadId: null,
      tokens: 0,
      version: 7,
      openedBy: null,
      times: 1,
      allowed: null,
      refusal: "The question is empty.",
      ...at("2025-12-24T10:00:00"),
    };
    stubService({ [RECORD]: () => ({ status: 200, body: { entries: [empty], next: null } }) });
    const { page } = await openRecord();
    await until(() => expect(open(page)).toContain("It was empty"));
    const title = page.querySelector(".tool-record-item bdi")?.textContent;
    expect(title).toBe("Refused: an empty question to Andy");
  });

  it.each<[ShelfToolNotificationOpens, string, string | undefined]>([
    [{ kind: "task", id: TASK_ID }, "This Task", `/tasks/${TASK_ID}`],
    [{ kind: "idea", id: TASK_ID }, "This Idea", `/work/ideas?idea=${TASK_ID}`],
    [{ kind: "initiative", id: TASK_ID }, "This Initiative", `/work/initiatives/${TASK_ID}`],
    [{ kind: "file", path: "reports/today.md" }, "Its file reports/today.md", undefined],
    [{ kind: "address", address: "https://example.com/a" }, "https://example.com/a", undefined],
    [{ kind: "tool" }, "The tool", undefined],
  ])("says what a Notification opens: %o", async (opens, words, address) => {
    const told: ShelfToolRecordNotification = {
      kind: "notification",
      id: "0d8c7a4e-3f51-4a0e-8b57-6a2f1f0f9c06",
      text: "vite 8 is out",
      opens,
      version: 7,
      openedBy: null,
      at: "2025-12-24T10:00:00.000Z",
    };
    stubService({ [RECORD]: () => ({ status: 200, body: { entries: [told], next: null } }) });
    const { page } = await openRecord();
    await until(() => expect(open(page)).toContain("Told everyone “vite 8 is out”"));
    expect(open(page)).toContain(`Opens${words}When`);
    expect(page.querySelector(".tool-record-entry dd a")?.getAttribute("href")).toBe(address);
  });

  it("reads on to the entry its address names, and shows more on a press", async () => {
    stubService({
      [RECORD]: () => ({ status: 200, body: { entries: [CREATED], next: "a b" } }),
      [`${RECORD}?after=a+b`]: () => ({ status: 200, body: { entries: [DECLINED], next: "c" } }),
      [`${RECORD}?after=c`]: () => ({ status: 200, body: { entries: [REFUSED], next: null } }),
    });
    const { page } = await openRecord(DECLINED.id);
    await until(() => expect(open(page)).toContain("Marta declined it"));
    expect(page.querySelectorAll(".tool-record-item")).toHaveLength(2);

    await act(async () => buttonNamed(page, "Show more")?.click());
    await until(() => expect(page.querySelectorAll(".tool-record-item")).toHaveLength(3));
    expect(buttonNamed(page, "Show more")).toBeUndefined();
  });

  it("says so while there is nothing, and reads again as the record changes", async () => {
    let entries: readonly ShelfToolRecordCreate[] = [];
    stubService(answersWith(() => entries));
    const { page } = await openRecord();
    await until(() => expect(page.textContent).toContain("Nothing here yet"));

    entries = [CREATED];
    tell({
      type: "shelf-tool.record-changed",
      occurredAt: "2025-12-24T10:00:00.000Z",
      toolId: TOOL_ID,
    });
    await until(() => expect(page.querySelectorAll(".tool-record-item")).toHaveLength(1));
  });

  it("shows why it can't be read, and says an entry isn't there", async () => {
    stubService({ [RECORD]: () => ({ status: 500, body: { message: "The database is down." } }) });
    const failed = await openRecord();
    await until(() => expect(failed.page.textContent).toContain("The record can't be read"));
    expect(failed.page.textContent).toContain("The database is down.");
    closePage();

    stubService(answersWith(() => [CREATED]));
    const { page } = await openRecord(REFUSED.id);
    await until(() => expect(open(page)).toBe("This entry isn't in the record."));
  });

  it("shows the list on a phone, then the entry alone with All entries", async () => {
    onAPhone();
    stubService(answersWith(() => [CREATED, ASKED]));
    const { page } = await openRecord();
    await until(() => expect(page.querySelectorAll(".tool-record-item")).toHaveLength(2));
    expect(page.querySelector(".tool-record-entry")).toBeNull();

    await act(async () => page.querySelectorAll<HTMLElement>(".tool-record-item")[1]?.click());
    await until(() => expect(open(page)).toContain("Not answered"));
    expect(page.querySelector(".tool-record-list")).toBeNull();
    await act(async () => page.querySelector<HTMLElement>(".tool-record-back")?.click());
    await until(() => expect(page.querySelectorAll(".tool-record-item")).toHaveLength(2));
  });
});
