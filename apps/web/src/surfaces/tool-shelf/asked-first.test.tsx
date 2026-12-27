import type {
  ShelfToolCreateContent,
  ShelfToolQuestionContent,
  ShelfToolWorkChangeContent,
} from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  buttonNamed,
  closePage,
  heldAnswer,
  openPage,
  stubService,
  until,
  type Answer,
  type Answers,
  type Sent,
} from "../../shell/page.fixtures.tsx";
import { frameOf, helloFrom, opensVersionOne, tabOf } from "./open-tool.fixtures.tsx";
import { TOOL, TOOL_ID } from "./tool-shelf.fixtures.ts";
import { ToolTab } from "./tool-tab.tsx";

const PATH = `/api/shelf-tools/${TOOL_ID}`;
const [FIRST, SECOND] = [
  "0d8c7a4e-3f51-4a0e-8b57-6a2f1f0f9c01",
  "0d8c7a4e-3f51-4a0e-8b57-6a2f1f0f9c02",
];
const TASK: ShelfToolCreateContent = {
  record: "task",
  title: "Update vite",
  description: "[The Office](https://example.com) says so.\n<img src=x>",
  projectId: "the-office",
  priority: "high",
  kind: "chore",
  tags: ["updates"],
};
const IDEA: ShelfToolCreateContent = {
  record: "idea",
  title: "Watch zod",
  notes: "",
  projectId: null,
};

const QUESTION: ShelfToolQuestionContent = {
  record: "question",
  person: { roleKey: "cto", name: "Andy" },
  question: "Is <b>this</b> urgent?",
  material: Array.from({ length: 13 }, (_, line) => `Line ${line + 1}`).join("\n"),
};

const ports: MessagePort[] = [];
afterEach(() => {
  for (const port of ports.splice(0)) port.close();
  closePage();
});

const answerPath = (id: string): string => `POST ${PATH}/creates/${id}/answer`;
const dialog = (): HTMLElement | null =>
  document.querySelector('[role="dialog"]:not([aria-hidden="true"] *)');
const button = (name: string): HTMLButtonElement => {
  const open = dialog();
  const found = open && buttonNamed(open, name);
  if (!found) throw new Error(`The window has no button named ${name}.`);
  return found;
};
const press = (name: string): Promise<void> => act(async () => button(name).click());
const takesPresses = (): Promise<void> =>
  until(() => expect(button("Don't create it").disabled).toBe(false));
const answersIn = (sent: readonly Sent[]): readonly Sent[] =>
  sent.filter(({ request }) => request.includes("/creates/"));

/** An open tool that asks for a Task and then an Idea, and what it hears back. */
async function askingTool(answers: Answers) {
  const asked = [
    { id: FIRST, content: TASK },
    { id: SECOND, content: IDEA },
  ];
  const sent = stubService({
    ...opensVersionOne,
    [`POST ${PATH}/calls`]: () => ({ status: 200, body: { asked: asked.shift() } }),
    ...answers,
  });
  const { page } = await openPage("/", { "/": tabOf(TOOL, <ToolTab />) });
  await until(() => expect(frameOf(page)).not.toBeNull());
  const port = helloFrom(frameOf(page));
  ports.push(port);
  const heard: unknown[] = [];
  port.addEventListener("message", ({ data }) => heard.push(data));
  port.start();
  port.postMessage({ id: 1, call: {} });
  port.postMessage({ id: 2, call: {} });
  await until(() =>
    expect(sent.filter(({ request }) => request.endsWith("/calls"))).toHaveLength(2),
  );
  await until(() => expect(dialog()).not.toBeNull());
  return { page, sent, heard };
}

const created = (id: string) => (): Answer => ({ status: 200, body: { answer: { id } } });
const declined = {
  refusal: { code: "asked-and-declined", message: "The user chose not to create it." },
};

describe("a create the user is asked first", () => {
  it("shows whole and as plain text, one at a time, and the tool hears how each ended alone", async () => {
    const { heard, sent } = await askingTool({
      [answerPath(FIRST)]: created("a-task"),
      [answerPath(SECOND)]: () => ({ status: 200, body: declined }),
    });
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(dialog()?.querySelector("h2")?.textContent).toBe("Tip splitter asks to create a Task");
    for (const words of ["the-office", "Chore", "High", "updates", "Backlog", TASK.title]) {
      expect(dialog()?.textContent).toContain(words);
    }
    const words = dialog()?.querySelector(`[aria-label="The tool's words"]`);
    expect(words?.textContent).toContain("[The Office](https://example.com) says so.\n<img src=x>");
    expect(words?.querySelector("a, img")).toBeNull();
    expect(heard).toEqual([]);

    await takesPresses();
    await press("Create the Task");
    await until(() => expect(heard).toEqual([{ id: 1, answer: { id: "a-task" } }]));
    await until(() =>
      expect(dialog()?.querySelector("h2")?.textContent).toBe(
        "Tip splitter asks to capture an Idea",
      ),
    );
    expect(dialog()?.textContent).toContain("Office-wide");

    // The next window holds presses off afresh.
    await press("Close");
    expect(answersIn(sent)).toHaveLength(1);
    await takesPresses();
    await press("Close");
    await until(() => expect(heard.slice(1)).toEqual([{ id: 2, ...declined }]));
    expect(answersIn(sent).map(({ body }) => body)).toEqual([{ create: true }, { create: false }]);
    expect(dialog()).toBeNull();
  });

  it("takes no press, Close, Esc or press outside in its first half second", async () => {
    const { sent } = await askingTool({});
    const outside = dialog()?.parentElement;
    await act(async () => {
      button("Create the Task").click();
      button("Close").click();
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
      outside?.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      outside?.dispatchEvent(new Event("pointerup", { bubbles: true }));
      outside?.click();
    });
    // Begun in that time, so it doesn't count though it ends after.
    act(() => void button("Close").dispatchEvent(new Event("pointerdown", { bubbles: true })));
    await takesPresses();
    await press("Close");

    expect(dialog()?.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.closest("button")).toBeNull();
    expect(answersIn(sent)).toEqual([]);
  });

  it("stays open with the service's words while the answer is refused, to press again", async () => {
    let shared = true;
    const { heard } = await askingTool({
      [answerPath(FIRST)]: () =>
        shared
          ? { status: 422, body: { message: "Stop sharing this tab first." } }
          : { status: 200, body: { answer: { id: "a-task" } } },
    });
    await takesPresses();
    await press("Create the Task");
    await until(() => expect(dialog()?.textContent).toContain("Stop sharing this tab first."));
    expect(heard).toEqual([]);

    shared = false;
    await press("Create the Task");
    await until(() => expect(heard).toEqual([{ id: 1, answer: { id: "a-task" } }]));
  });

  it("tells the user when what they allowed wasn't created", async () => {
    await askingTool({
      [answerPath(FIRST)]: () => ({
        status: 200,
        body: { refusal: { code: "alarm", message: "The fire alarm is on." } },
      }),
    });
    await takesPresses();
    await press("Create the Task");
    await until(() =>
      expect(document.body.textContent).toContain("The Task wasn't created. The fire alarm is on."),
    );
  });

  it("is declined, with those behind it, as the user leaves the tool", async () => {
    const { sent } = await askingTool({});
    closePage();
    expect(answersIn(sent)).toEqual(
      [FIRST, SECOND].map((id) => ({ request: answerPath(id), body: { create: false } })),
    );
  });

  it("isn't declined over the answer on its way as the browser tab goes", async () => {
    const held = heldAnswer();
    const { sent } = await askingTool({ [answerPath(FIRST)]: () => held.promise });
    await takesPresses();
    await press("Create the Task");
    window.dispatchEvent(Object.assign(new Event("pagehide"), { persisted: true }));
    expect(answersIn(sent)).toHaveLength(1);
    window.dispatchEvent(Object.assign(new Event("pagehide"), { persisted: false }));

    expect(answersIn(sent)).toEqual([
      { request: answerPath(FIRST), body: { create: true } },
      { request: answerPath(SECOND), body: { create: false } },
    ]);
  });
});

const answered = (sent: readonly Sent[]): readonly Sent[] =>
  sent.filter(({ request }) => request.includes("/questions/"));

describe("a question the user is asked first", () => {
  const ANSWER = `POST ${PATH}/questions/${FIRST}/answer`;
  const ASK = { call: "ask", person: "cto", question: QUESTION.question, material: "A log." };

  /** An open tool that lists the people it may ask, then asks one. */
  async function asks(answers: Answers) {
    const sent = stubService({
      ...opensVersionOne,
      [`POST ${PATH}/calls`]: (body) => ({
        status: 200,
        body:
          (body as { call: { call: string } }).call.call === "ask"
            ? { asked: { id: FIRST, content: QUESTION } }
            : { answer: { people: [{ id: "cto", name: "Andy" }] } },
      }),
      ...answers,
    });
    const { page } = await openPage("/", { "/": tabOf(TOOL, <ToolTab />) });
    await until(() => expect(frameOf(page)).not.toBeNull());
    const port = helloFrom(frameOf(page));
    ports.push(port);
    const heard: unknown[] = [];
    port.addEventListener("message", ({ data }) => heard.push(data));
    port.start();
    port.postMessage({ id: 1, call: { call: "people.list" } });
    await until(() =>
      expect(heard).toEqual([{ id: 1, answer: { people: [{ id: "cto", name: "Andy" }] } }]),
    );
    port.postMessage({ id: 2, call: ASK });
    await until(() => expect(dialog()).not.toBeNull());
    return { sent, heard };
  }

  it("shows it and its material apart, folded when long, and the tool hears its id", async () => {
    const { sent, heard } = await asks({
      [ANSWER]: () => ({ status: 200, body: { answer: { id: FIRST } } }),
    });
    expect(sent.find(({ body }) => JSON.stringify(body)?.includes('"ask"'))?.body).toMatchObject({
      version: 1,
      call: ASK,
    });
    expect(dialog()?.querySelector("h2")?.textContent).toBe(
      "Tip splitter asks to put a question to Andy",
    );
    const material = (): Element | null | undefined =>
      dialog()?.querySelector(".tool-material > p");
    expect(dialog()?.querySelector(".tool-create-words")?.textContent).toBe(QUESTION.question);
    expect(material()?.textContent).toBe(QUESTION.material);
    expect(material()?.hasAttribute("data-folded")).toBe(true);
    await until(() => expect(button("Ask Andy").disabled).toBe(false));
    await press("Show it whole");
    expect(material()?.hasAttribute("data-folded")).toBe(false);
    expect(dialog()?.textContent).toContain(
      "Andy works with their own Office tools. Settings, access and Plans stay refused.",
    );

    await press("Ask Andy");
    await until(() => expect(heard.slice(1)).toEqual([{ id: 2, answer: { id: FIRST } }]));
    expect(answered(sent)).toEqual([{ request: ANSWER, body: { ask: true } }]);
    expect(document.body.textContent).toContain("The question was put.");
  });

  it("isn't put when the user says so, nor as they leave the tool", async () => {
    const refused = { refusal: { code: "asked-and-declined", message: "Not asked." } };
    const first = await asks({ [ANSWER]: () => ({ status: 200, body: refused }) });
    await until(() => expect(button("Don't ask").disabled).toBe(false));
    await press("Don't ask");
    await until(() => expect(first.heard.slice(1)).toEqual([{ id: 2, ...refused }]));
    expect(answered(first.sent)).toEqual([{ request: ANSWER, body: { ask: false } }]);
    closePage();

    const { sent } = await asks({});
    closePage();
    expect(answered(sent)).toEqual([{ request: ANSWER, body: { ask: false } }]);
  });
});

async function pressOnceTaken(name: string): Promise<void> {
  await until(() => expect(button(name).disabled).toBe(false));
  await press(name);
}
const field = (name: string): Element | null | undefined =>
  dialog()?.querySelector(`[role="group"][aria-label="${name}"]`);

describe("a change of work the user is asked first", () => {
  const ANSWER = `POST ${PATH}/work-changes/${FIRST}/answer`;
  const TASK_ID = "7c1f2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f";
  const about = { of: "task", id: TASK_ID, title: "Update vite", projectId: "the-office" } as const;
  const CHANGE: ShelfToolWorkChangeContent = {
    ...about,
    record: "change",
    change: {
      title: { from: "Update vite", to: "Update vite to 7.2.5" },
      description: { from: "", to: "[The Office](https://example.com)\n<img src=x>" },
      priority: { from: "normal", to: "high" },
      tags: { from: [], to: ["updates", "web"] },
    },
  };
  const START: ShelfToolWorkChangeContent = { ...about, record: "start" };
  const DROPPED_IDEA: ShelfToolWorkChangeContent = {
    ...about,
    record: "drop",
    of: "idea",
    projectId: null,
  };

  async function asks(content: ShelfToolWorkChangeContent, answers: Answers = {}) {
    const sent = stubService({
      ...opensVersionOne,
      [`POST ${PATH}/calls`]: () => ({ status: 200, body: { asked: { id: FIRST, content } } }),
      [ANSWER]: () => ({ status: 200, body: { answer: { id: TASK_ID } } }),
      ...answers,
    });
    const { page } = await openPage("/", { "/": tabOf(TOOL, <ToolTab />) });
    await until(() => expect(frameOf(page)).not.toBeNull());
    const port = helloFrom(frameOf(page));
    ports.push(port);
    const heard: unknown[] = [];
    port.addEventListener("message", ({ data }) => heard.push(data));
    port.start();
    port.postMessage({ id: 1, call: {} });
    await until(() => expect(dialog()).not.toBeNull());
    return { heard, answered: () => sent.filter(({ request }) => request === ANSWER) };
  }
  it("shows each field now and as it would be, as plain text, and the Task as a link", async () => {
    const { heard, answered: answers } = await asks(CHANGE);
    expect(dialog()?.querySelector("h2")?.textContent).toBe("Tip splitter asks to change a Task");
    const link = dialog()?.querySelector("dl a");
    expect(link?.textContent).toBe("Update vite");
    expect(link?.getAttribute("href")).toBe(`/tasks/${TASK_ID}`);
    // Leaving the tool's page would decline it.
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(field("Title")?.textContent).toBe(
      "TitleNowUpdate viteAs it would beUpdate vite to 7.2.5",
    );
    expect(field("Description")?.textContent).toBe(
      "DescriptionNowEmptyAs it would be[The Office](https://example.com)\n<img src=x>",
    );
    expect(field("Description")?.querySelector("a, img")).toBeNull();
    expect(field("Priority")?.textContent).toBe("PriorityNowNormalAs it would beHigh");
    expect(field("Tags")?.textContent).toBe("TagsNowNoneAs it would beupdatesweb");
    expect(field("Notes")).toBeNull();
    expect(dialog()?.textContent).toContain(
      "These are the tool's words. To stop being asked, set Change Tasks and Ideas to Allowed on the tool's Access tab.",
    );

    await pressOnceTaken("Change it");
    await until(() => expect(heard).toEqual([{ id: 1, answer: { id: TASK_ID } }]));
    expect(answers()).toEqual([{ request: ANSWER, body: { allow: true } }]);
    expect(document.body.textContent).toContain("The Task was changed.");
  });

  it("names an Office-wide Idea to drop, and doesn't when the user says so", async () => {
    const { heard, answered: answers } = await asks(DROPPED_IDEA, {
      [ANSWER]: () => ({ status: 200, body: declined }),
    });
    expect(dialog()?.querySelector("h2")?.textContent).toBe("Tip splitter asks to drop an Idea");
    expect(dialog()?.querySelector("dl a")?.getAttribute("href")).toBe(
      `/work/ideas?idea=${TASK_ID}`,
    );
    expect(dialog()?.textContent).toContain("Office-wide");
    await pressOnceTaken("Don't drop it");
    await until(() => expect(heard).toEqual([{ id: 1, ...declined }]));
    expect(answers()).toEqual([{ request: ANSWER, body: { allow: false } }]);
  });

  it("shows what starting a Task runs on and uses, and says why it wasn't started", async () => {
    await asks(START, {
      [`GET ${PATH}`]: () => ({ status: 200, body: { ...TOOL, tokenLimit: 50_000 } }),
      "GET /api/usage-estimates": () => ({
        status: 200,
        body: [
          {
            taskId: TASK_ID,
            usageEstimate: {
              basis: { source: "planner" },
              engines: [{ engineId: "claude-code", tokens: 120_000 }],
            },
          },
        ],
      }),
      [ANSWER]: () => ({
        status: 200,
        body: { refusal: { code: "limit", message: "It used its tokens of today." } },
      }),
    });
    expect(dialog()?.querySelector("h2")?.textContent).toBe("Tip splitter asks to start a Task");
    await until(() =>
      expect(dialog()?.textContent).toContain("Its tokens count toward the tool's 50,000 a day."),
    );
    await until(() => expect(dialog()?.textContent).toContain("Expected: 120k tokens"));
    expect(dialog()?.textContent).toContain("set Start Tasks to Allowed");
    await pressOnceTaken("Start it");
    await until(() =>
      expect(document.body.textContent).toContain(
        "The Task wasn't started. It used its tokens of today.",
      ),
    );
  });
});
