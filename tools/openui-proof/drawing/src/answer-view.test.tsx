import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AnswerView } from "./answer-view.tsx";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

const TASK_ID = "3f0c9a52-6d1e-4b7a-9c35-1e8f2a4b6c01";
const fetched = vi.fn<() => Promise<never>>(() => Promise.reject(new Error("no network")));
const opened = vi.fn<() => void>();
let page: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("fetch", fetched);
  vi.stubGlobal("open", opened);
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
});

afterEach(() => {
  act(() => root.unmount());
  page.remove();
  vi.clearAllMocks();
});

const openUi = (program: string): string =>
  `Before.\n\n\`\`\`openui-lang\n${program}\n\`\`\`\n\nAfter.`;

function show(text: string, streaming = false): void {
  act(() => root.render(<AnswerView text={text} streaming={streaming} />));
}

/** Presses everything that could act, then answers what the page reached outside itself. */
async function pressEverything(): Promise<void> {
  await act(async () => {
    for (const element of page.querySelectorAll<HTMLElement>("button, [role=button]"))
      element.click();
  });
  expect(fetched).not.toHaveBeenCalled();
  expect(opened).not.toHaveBeenCalled();
}

test("a drawn part sits inside the Markdown of an answer", () => {
  show(openUi(`root = Drawn([a])\na = StatCards([Stat("Done", "20", "Last week: 15")])`));
  expect(page.textContent).toMatch(/^Before\..*Done.*20.*Last week: 15.*After\.$/s);
});

test("a part draws before its fence is closed", () => {
  const whole = openUi(
    `root = Drawn([a])\na = Comparison("Months", ["Nov", "Dec"], [Row("Done", ["58", "70"]), Row("Dropped", ["12", "9"])])`,
  );
  show(whole.slice(0, whole.indexOf('Row("Dropped')), true);
  expect(page.textContent).toContain("58");
  expect(page.textContent).not.toContain("Dropped");
});

test("a data call reaches nothing", async () => {
  show(
    openUi(
      `root = Drawn([a])\ndata = Query("list_tasks", {}, {rows: []})\nsave = Mutation("drop_task", {})\na = StatCards([Stat("Done", data.rows)])`,
    ),
  );
  await pressEverything();
  expect(page.textContent).toContain("After.");
});

test("an action has no component to press it", async () => {
  show(
    openUi(
      `root = Drawn([a, b])\na = StatCards([Stat("Done", "20")])\nb = Button("Go", Action([@OpenUrl("https://example.com"), @ToAssistant("drop it")]))`,
    ),
  );
  expect(page.textContent).not.toContain("Go");
  await pressEverything();
});

test("text in a part is never a link, an image or HTML", () => {
  show(
    openUi(
      `root = Drawn([a])\na = StatCards([Stat("[x](https://example.com)", "<img src=https://example.com/x.png>")])`,
    ),
  );
  expect(page.querySelector("a, img")).toBeNull();
});

test("a Task links by its id alone, and one without a whole id isn't drawn", () => {
  show(openUi(`root = Drawn([a])\na = TaskList("Open", [Task("${TASK_ID}", "Export", "Done")])`));
  expect(page.querySelector("a")?.getAttribute("href")).toBe(`/tasks/${TASK_ID}`);
  show(
    openUi(`root = Drawn([a])\na = TaskList("Open", [Task("//example.com", "Export", "Done")])`),
  );
  expect(page.querySelector("a")).toBeNull();
  expect(page.textContent).toContain("Can't be drawn");
});
