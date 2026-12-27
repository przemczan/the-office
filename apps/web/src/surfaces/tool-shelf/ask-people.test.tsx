import type { ShelfTool, ShelfToolAccess, ShelfToolTokensToday } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  shownText,
  stubService,
  typed,
  until,
  type Answers,
  type Sent,
} from "../../shell/page.fixtures.tsx";
import { AccessTab } from "./access-tab.tsx";
import { tabOf, tell } from "./open-tool.fixtures.tsx";
import { ReviewInAddress } from "./review-dialog.tsx";
import { limitTyped, startedEarlierWords } from "./token-limit-words.ts";
import { TOOL, TOOL_ID, toolVersion } from "./tool-shelf.fixtures.ts";

afterEach(closePage);

const PATH = `/api/shelf-tools/${TOOL_ID}`;
const ASKS = { key: "ask-people", reason: "To sum up the day." } as const;
const THREAD_ID = "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";
const TASK_ID = "7c1f2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f";

const row = (setting: ShelfToolAccess["setting"], people: string[]): ShelfToolAccess => ({
  ...ASKS,
  setting,
  projects: null,
  installedApps: null,
  people,
  givenBy: null,
});
const report = (access: ShelfToolAccess, tokenLimit: number | null = 200_000): ShelfTool => ({
  ...TOOL,
  access: [access],
  tokenLimit,
});
const WAITS: ShelfTool = {
  ...TOOL,
  versionInUse: null,
  waitingVersion: 1,
  versions: [{ ...toolVersion(1), asksFor: [ASKS] }],
};

const today = (used: number, usedBy: ShelfToolTokensToday["usedBy"] = []) => ({
  used,
  resetsAt: new Date(new Date().setHours(24, 0, 0, 0)).toISOString(),
  usedBy,
});
const ok = (body: unknown) => () => ({ status: 200, body });

async function opened(tool: ShelfTool, answers: Answers = {}, path = "/") {
  const sent = stubService({
    "GET /api/shared-tabs": ok({ sharedTabs: [] }),
    "GET /api/shelf-tools-people": ok({
      people: [
        { roleKey: "cto", name: "Andy" },
        { roleKey: "developer", name: "Jim" },
      ],
    }),
    [`GET ${PATH}/data`]: ok({ dataFormat: 1, values: 0, bytes: 0, changedAt: null, copies: [] }),
    [`GET ${PATH}/tokens-today`]: ok(today(0)),
    ...answers,
  });
  const shown = tabOf(
    tool,
    <>
      <AccessTab />
      <ReviewInAddress />
    </>,
  );
  const { page } = await openPage(path, { "/": shown });
  return { page, sent };
}

const dialog = (): HTMLElement => {
  const open = document.querySelector<HTMLElement>('[role="dialog"]');
  if (open === null) throw new Error("No window is open.");
  return open;
};
async function press(scope: () => ParentNode, name: string): Promise<void> {
  await until(() => expect(buttonNamed(scope(), name)?.disabled).toBe(false));
  await act(async () => buttonNamed(scope(), name)?.click());
}
async function tick(roleKey: string): Promise<void> {
  const box = (): HTMLInputElement | null => dialog().querySelector(`input[value="${roleKey}"]`);
  await until(() => expect(box()).not.toBeNull());
  await act(async () => box()?.click());
}
const changes = (sent: readonly Sent[]): Sent[] =>
  sent.filter(({ request }) => !request.startsWith("GET"));

describe("the people a tool may ask", () => {
  it("are picked in the window the row leads to, from nobody yet", async () => {
    const put = `PUT ${PATH}/people`;
    const { page, sent } = await opened(report(row("asked", [])), {
      [put]: ok(report(row("asked", ["cto"]))),
    });
    await press(() => page, "1 row has nothing picked yet");
    expect(document.activeElement).toBe(buttonNamed(page, "Ask people: Nobody yet"));

    await press(() => page, "Ask people: Nobody yet");
    await tick("cto");
    expect(shownText(dialog())).toContain("People it may ask");
    await press(dialog, "Save");

    await until(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
    expect(changes(sent)).toEqual([{ request: put, body: { key: ASKS.key, people: ["cto"] } }]);
  });

  it("are named on the row, and one who can't be asked any more doesn't count", async () => {
    const { page } = await opened(report(row("allowed", ["cto", "developer"])));
    await until(() => expect(buttonNamed(page, "Ask people: Andy and Jim")).toBeDefined());
    closePage();

    const gone = await opened(report(row("allowed", ["let-go"])));
    await until(() => expect(buttonNamed(gone.page, "Ask people: Nobody yet")).toBeDefined());
  });

  it("keep one who can't be asked now as the others are changed", async () => {
    const put = `PUT ${PATH}/people`;
    const { page, sent } = await opened(report(row("asked", ["let-go", "cto"])), {
      [put]: ok(report(row("asked", ["let-go", "cto", "developer"]))),
    });
    await press(() => page, "Ask people: Andy");
    await tick("developer");
    await press(dialog, "Save");

    await until(() =>
      expect(changes(sent)).toEqual([
        { request: put, body: { key: ASKS.key, people: ["let-go", "cto", "developer"] } },
      ]),
    );
  });
});

describe("the daily token limit", () => {
  it("is set as the first row that uses tokens is allowed, and not again after", async () => {
    const put = `PUT ${PATH}/access`;
    const first = await opened(report(row("off", []), null), {
      [put]: ok(report(row("asked", []))),
    });
    expect(shownText(first.page)).toContain("sets a daily token limit of 200,000 tokens");
    await press(() => first.page, "Asked first");
    await until(() =>
      expect(changes(first.sent)).toEqual([
        {
          request: put,
          body: { version: 1, key: ASKS.key, setting: "asked", tokenLimit: 200_000 },
        },
      ]),
    );
    closePage();

    const again = await opened(report(row("asked", [])), { [put]: ok(report(row("allowed", []))) });
    await press(() => again.page, "Allowed");
    await until(() =>
      expect(changes(again.sent)[0]?.body).toEqual({
        version: 1,
        key: ASKS.key,
        setting: "allowed",
      }),
    );
  });

  it("comes with Start Tasks too, for a tool that asks nobody", async () => {
    const put = `PUT ${PATH}/access`;
    const start = { ...row("off", []), key: "start-tasks", people: null } as const;
    const { page, sent } = await opened(report(start, null), {
      [put]: ok(report({ ...start, setting: "asked" })),
    });
    expect(shownText(page)).toContain(
      "Allowing Start Tasks, or having it asked first, sets a daily token limit of 200,000 tokens",
    );
    await press(() => page, "Asked first");
    await until(() =>
      expect(changes(sent)[0]?.body).toEqual({
        version: 1,
        key: "start-tasks",
        setting: "asked",
        tokenLimit: 200_000,
      }),
    );
  });

  it("is saved once changed, and never too low", async () => {
    const put = `PUT ${PATH}/token-limit`;
    const { page, sent } = await opened(report(row("asked", ["cto"])), {
      [put]: ok(report(row("asked", ["cto"]), 50_000)),
    });
    expect(buttonNamed(page, "Save")).toBeUndefined();
    typed(page, "Daily token limit", "9,999");
    expect(buttonNamed(page, "Save")?.disabled).toBe(true);
    expect(page.textContent).toContain("A daily token limit is 10,000 tokens or more.");

    typed(page, "Daily token limit", "50,000");
    await press(() => page, "Save");
    await until(() =>
      expect(changes(sent)).toEqual([{ request: put, body: { tokenLimit: 50_000 } }]),
    );
  });

  it("shows what the tool used today and by what, read again as its record changes", async () => {
    const startedAt = new Date().toISOString();
    let used = today(124_000, [
      {
        kind: "question",
        questionId: "0d8c7a4e-3f51-4a0e-8b57-6a2f1f0f9c01",
        question: "Sum up yesterday's Tasks",
        roleKey: "cto",
        threadId: THREAD_ID,
        tokens: 100_000,
        startedAt,
        startedEarlier: false,
      },
      {
        kind: "task",
        taskId: TASK_ID,
        title: "Update vite",
        tokens: 24_000,
        startedAt: new Date(new Date().setHours(-1)).toISOString(),
        startedEarlier: true,
      },
    ]);
    const { page } = await opened(report(row("asked", ["cto"])), {
      [`GET ${PATH}/tokens-today`]: () => ({ status: 200, body: used }),
      [`GET /api/threads/${THREAD_ID}`]: () => ({ status: 404, body: { message: "Gone." } }),
    });
    await until(() =>
      expect(page.textContent).toContain("124,000 of 200,000 used today · resets 00:00"),
    );
    const rows = [...page.querySelectorAll('[aria-label="What used it"] li')].map(shownText);
    expect(rows).toEqual(["Sum up yesterday's Tasks100,000", "Update viteStarted yesterday24,000"]);
    expect(page.querySelector(`a[href="/tasks/${TASK_ID}"]`)?.textContent).toBe("Update vite");
    expect(page.textContent).not.toContain("Used up.");

    used = today(200_500);
    tell({ type: "shelf-tool.record-changed", occurredAt: startedAt, toolId: TOOL_ID });
    await until(() =>
      expect(page.textContent).toContain(
        "Used up. It asks and starts nothing more until 00:00. What runs goes on.",
      ),
    );
  });

  it("reads what was typed, or says why it is no limit", () => {
    expect(limitTyped("200,000")).toEqual({ limit: 200_000 });
    expect(limitTyped(" ")).toEqual({ problem: "Set a daily token limit." });
    expect(limitTyped("2.5")).toEqual({
      problem: "A daily token limit is a whole number of tokens.",
    });
    expect(startedEarlierWords(new Date().toISOString())).toBe("Started before the day turned");
  });
});

describe("Ask people in a version's review", () => {
  it("is given with its people and the limit, and needs one", async () => {
    const use = `POST ${PATH}/versions/1/use-reviewed`;
    const { sent } = await opened(WAITS, { [use]: ok(TOOL) }, "/?review=1");
    await press(dialog, "Ask people: Nobody yet");
    await tick("developer");
    await press(dialog, "Save");
    await until(() => expect(buttonNamed(dialog(), "Ask people: Jim")).toBeDefined());

    typed(dialog(), "Daily token limit", "");
    const main = "Allow 1 and use version 1";
    expect(buttonNamed(dialog(), main)?.disabled).toBe(true);
    expect(buttonNamed(dialog(), main)?.title).toBe("Set a daily token limit.");
    typed(dialog(), "Daily token limit", "300000");
    await press(dialog, main);

    expect(changes(sent)).toEqual([
      {
        request: use,
        body: {
          access: { [ASKS.key]: "asked" },
          projects: {},
          people: { [ASKS.key]: ["developer"] },
          tokenLimit: 300_000,
        },
      },
    ]);
  });

  it("sends the tool's own limit only once it is changed, so a newer one stays", async () => {
    const use = `POST ${PATH}/versions/1/use-reviewed`;
    const { sent } = await opened(
      { ...WAITS, tokenLimit: 150_000 },
      { [use]: ok(TOOL) },
      "/?review=1",
    );
    await until(() => expect(shownText(dialog())).toContain("Daily token limit"));
    await press(dialog, "Allow 1 and use version 1");
    expect(changes(sent)[0]?.body).not.toHaveProperty("tokenLimit");
  });

  it("is asked for with Start Tasks alone too", async () => {
    const asksToStart = { key: "start-tasks", reason: "To start updates." } as const;
    await opened(
      { ...WAITS, versions: [{ ...toolVersion(1), asksFor: [asksToStart] }] },
      {},
      "/?review=1",
    );
    await until(() => expect(shownText(dialog())).toContain("Daily token limit"));
  });

  it("asks for no limit once it is Off", async () => {
    const use = `POST ${PATH}/versions/1/use-reviewed`;
    const { sent } = await opened(WAITS, { [use]: ok(TOOL) }, "/?review=1");
    await press(dialog, "Off");
    expect(shownText(dialog())).not.toContain("Daily token limit");
    await press(dialog, "Use version 1");
    expect(changes(sent)[0]?.body).toEqual({ access: { [ASKS.key]: "off" }, projects: {} });
  });
});
