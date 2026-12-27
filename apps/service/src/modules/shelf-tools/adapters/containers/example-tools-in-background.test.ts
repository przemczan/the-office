import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { ToolCallRefused, type ToolCall } from "../../domain/tool-call.js";
import type { ToolEvent } from "../../domain/tool-event.js";
import { refuseBadName } from "../../domain/saved-data.js";
import { runInNode } from "./runner-conversation.fixtures.js";

const EXAMPLES = new URL("../../../../../shelf-tool-examples/", import.meta.url);

function filesOf(example: string): Readonly<Record<string, string>> {
  const folder = new URL(`${example}/files/`, EXAMPLES);
  return Object.fromEntries(
    readdirSync(folder).map((path) => [path, readFileSync(new URL(path, folder), "utf8")]),
  );
}

type CallName = ToolCall["call"];
type Call<Name extends CallName> = Extract<ToolCall, { readonly call: Name }>;
type Answers = { [Name in CallName]?: (call: Call<Name>) => unknown };

/** The Office as one tool meets it: its data is kept from run to run, the rest is the test's. */
class ToolOffice {
  readonly data = new Map<string, unknown>();
  readonly calls: ToolCall[] = [];
  private readonly revisions = new Map<string, number>();

  constructor(
    private readonly example: string,
    readonly answers: Answers,
  ) {}

  made<Name extends CallName>(name: Name): Call<Name>[] {
    return this.calls.filter((call): call is Call<Name> => call.call === name);
  }

  async run(event: Partial<ToolEvent> & Pick<ToolEvent, "kind">): Promise<readonly string[]> {
    const { end, log } = await runInNode(filesOf(this.example), {
      events: [{ id: randomUUID(), record: "tool-1", at: new Date(), ...event }],
      answer: (call) => this.answer(call),
    });
    if (end.kind !== "done") throw new Error(`The run ended as ${JSON.stringify(end)}`);
    return log;
  }

  private async answer(call: ToolCall): Promise<unknown> {
    this.calls.push(call);
    switch (call.call) {
      case "data.get":
        return { value: this.data.get(call.name), revision: this.revisions.get(call.name) ?? 0 };
      case "data.set": {
        refuseBadName(call.name);
        const revision = this.revisions.get(call.name) ?? 0;
        if (call.ifRevision !== undefined && call.ifRevision !== revision) return { saved: false };
        this.data.set(call.name, call.value);
        this.revisions.set(call.name, revision + 1);
        return { saved: true };
      }
      case "data.delete":
        this.data.delete(call.name);
        return {};
      case "data.list":
        return { names: [...this.data.keys()].filter((name) => name.startsWith(call.startsWith)) };
      default: {
        const answer = this.answers[call.call] as ((asked: ToolCall) => unknown) | undefined;
        if (!answer) throw new ToolCallRefused("not-allowed", `${call.call} isn't allowed.`);
        return answer(call);
      }
    }
  }
}

const refuse = (code: ToolCallRefused["code"], message: string) => () => {
  throw new ToolCallRefused(code, message);
};

const releaseOf = (tag: string, publishedAt: string, isPreRelease = false) => ({
  tag,
  name: tag,
  notes: "",
  isPreRelease,
  publishedAt,
  author: "ann",
  address: `https://github.com/acme/widget/releases/tag/${tag}`,
});

const taskOf = (title: string, createdAt: string, endedAt: string | null = null) => ({
  id: randomUUID(),
  title,
  kind: "feature",
  state: endedAt ? "done" : "backlog",
  priority: "normal",
  tags: [],
  projectId: "widget",
  initiativeId: null,
  createdAt,
  endedAt,
});

const readingOf = (output: string) => ({
  readAt: new Date().toISOString(),
  ending: "succeeded",
  reason: null,
  output,
});

describe("Release radar at night", () => {
  const FIRST = releaseOf("v1.2.2", "2026-10-01T08:00:00Z");
  const SECOND = releaseOf("v1.2.3", "2026-11-01T08:00:00Z");
  const followed = (name: string) => ({
    name,
    since: FIRST.publishedAt,
    looked: FIRST.publishedAt,
    told: FIRST.publishedAt,
  });

  it("tells once of a new release, with a link to its notes, past a page of pre-releases", async () => {
    const pages = [[releaseOf("v2.0.0-rc.1", "2026-12-01T08:00:00Z", true)], [SECOND, FIRST]];
    const radar = new ToolOffice("project-release-radar", {
      "repository.releases": ({ page }) => ({
        content: { releases: pages[page - 1], nextPage: page < pages.length ? page + 1 : null },
      }),
      notify: () => null,
    });
    radar.data.set("project/widget", followed("Widget"));

    await radar.run({ kind: "schedule.due" });
    await radar.run({ kind: "schedule.due" });

    expect(radar.made("notify")).toEqual([
      {
        call: "notify",
        text: "Widget 1.2.3 is out",
        opens: { kind: "address", address: SECOND.address },
      },
    ]);
    expect(radar.data.get("project/widget")).toMatchObject({ told: SECOND.publishedAt });
    expect(radar.data.get("releases/widget")).toMatchObject({
      releases: [{ tag: "v1.2.3" }, { tag: "v1.2.2" }],
    });
  });

  it("tells once of a pre-release made a full release, whose date is before the last one told", async () => {
    const early = releaseOf("v2.0.0", "2026-10-15T08:00:00Z", true);
    let releases = [SECOND, early, FIRST];
    const radar = new ToolOffice("project-release-radar", {
      "repository.releases": () => ({ content: { releases, nextPage: null } }),
      notify: () => null,
    });
    const told = { ...followed("Widget"), told: SECOND.publishedAt };
    radar.data.set("project/widget", told);

    await radar.run({ kind: "schedule.due" });
    expect(radar.made("notify")).toEqual([]);

    releases = [SECOND, { ...early, isPreRelease: false }, FIRST];
    radar.answers.notify = refuse("limit", "No more today.");
    await radar.run({ kind: "schedule.due" });
    radar.answers.notify = () => null;
    await radar.run({ kind: "schedule.due" });
    await radar.run({ kind: "schedule.due" });

    expect(radar.made("notify").map(({ text }) => text)).toEqual([
      "Widget 2.0.0 is out",
      "Widget 2.0.0 is out",
    ]);
    expect(radar.data.get("project/widget")).toEqual({ ...told, preReleases: [] });
  });

  it("looks at the others when one can't be read, and tells later of what it couldn't tell", async () => {
    const radar = new ToolOffice("project-release-radar", {
      "repository.releases": ({ project }) => {
        if (project === "gone") throw new ToolCallRefused("not-available", "It isn't on GitHub.");
        return { content: { releases: [SECOND, FIRST], nextPage: null } };
      },
      notify: refuse("limit", "No more today."),
    });
    radar.data.set("project/gone", followed("A gone one"));
    radar.data.set("project/widget", followed("Widget"));

    expect(await radar.run({ kind: "schedule.due" })).toEqual([
      "A gone one: It isn't on GitHub.",
      "Widget: No more today.",
    ]);
    radar.answers.notify = () => null;
    await radar.run({ kind: "schedule.due" });

    expect(radar.made("notify")).toHaveLength(2);
    expect(radar.data.get("project/widget")).toMatchObject({ told: SECOND.publishedAt });
  });
});

describe("Morning report", () => {
  // By the parts of a date, so the test holds in any time zone.
  const MORNING = new Date(2026, 11, 2, 7);
  const YESTERDAY = new Date(2026, 11, 1, 23, 30).toISOString();
  const EARLIER = new Date(2026, 10, 3, 12).toISOString();
  const TODAY = new Date(2026, 11, 2, 0, 30).toISOString();
  const DAY = "report/2026-12-01";
  let report: ToolOffice;
  let written: Map<string, string>;

  beforeEach(() => {
    written = new Map();
    report = new ToolOffice("morning-report", {
      "read.projects": () => ({ projects: [{ id: "widget", name: "Widget" }] }),
      "read.tasks": ({ after }) =>
        after
          ? { tasks: [taskOf("Old, ended yesterday", EARLIER, YESTERDAY)], next: null }
          : {
              tasks: [taskOf("Made today", TODAY), taskOf("Made yesterday", YESTERDAY)],
              next: { at: new Date(YESTERDAY), id: randomUUID() },
            },
      "people.list": () => ({
        people: [
          { id: "cto", name: "Andy" },
          { id: "planner", name: "Jan" },
        ],
      }),
      ask: () => ({ id: "question-1" }),
      "files.read": ({ path }) => {
        const text = written.get(path);
        const bytes = new TextEncoder().encode(text ?? "");
        return text === undefined ? null : { bytes, size: bytes.length, changeTag: "tag-1" };
      },
      "files.write": ({ path, content }) => {
        written.set(path, new TextDecoder().decode(content));
        return { changeTag: "tag-1" };
      },
      notify: () => null,
    });
  });

  const answered = (outcome: ToolEvent["outcome"], answer?: string) =>
    report.run({
      kind: "question.answered",
      record: "question-1",
      ...(outcome && { outcome }),
      ...(answer !== undefined && { answer }),
    });

  it("asks the person chosen about yesterday's Tasks, once, their titles apart from its own words", async () => {
    report.data.set("person", "planner");

    await report.run({ kind: "schedule.due", at: MORNING });
    await report.run({ kind: "schedule.due", at: MORNING });

    const [asked, ...more] = report.made("ask");
    expect(more).toEqual([]);
    expect(asked).toMatchObject({ person: "planner" });
    expect(asked?.question).toContain("2026-12-01");
    expect(asked?.question).not.toContain("yesterday");
    const lines = asked?.material.split("\n").map((line) => JSON.parse(line) as unknown);
    expect(lines).toMatchObject([
      { title: "Made yesterday", project: "Widget", createdThatDay: true, endedThatDay: false },
      { title: "Old, ended yesterday", createdThatDay: false, endedThatDay: true },
    ]);
    expect(report.data.get(DAY)).toMatchObject({ state: "asked", personName: "Jan" });
  });

  it("asks nobody about a day without Tasks", async () => {
    report.answers["read.tasks"] = () => ({ tasks: [taskOf("Made today", TODAY)], next: null });

    await report.run({ kind: "schedule.due", at: MORNING });

    expect(report.made("ask")).toEqual([]);
    expect(report.data.get(DAY)).toEqual({ state: "nothing" });
  });

  it("saves the answer as a document and tells of it, also when the user was asked first", async () => {
    report.answers.ask = () => ({ waiting: "question-1" });
    await report.run({ kind: "schedule.due", at: MORNING });

    await answered("answered", "# Two Tasks");
    await answered("answered", "# Two Tasks");

    expect([...written]).toEqual([["2026-12-01.md", "# Two Tasks"]]);
    expect(report.made("notify")).toEqual([
      {
        call: "notify",
        text: "The report of 2026-12-01 is ready",
        opens: { kind: "file", path: "2026-12-01.md" },
      },
    ]);
    expect(report.data.get(DAY)).toEqual({ state: "ready", path: "2026-12-01.md" });
  });

  it("keeps an answer its folder refuses, and saves it at the next run", async () => {
    const write = report.answers["files.write"];
    report.answers["files.write"] = refuse("files-unreachable", "The storage doesn't answer.");
    await report.run({ kind: "schedule.due", at: MORNING });
    await answered("answered", "# Two Tasks");
    expect(report.data.get(DAY)).toEqual({
      state: "answered",
      text: "# Two Tasks",
      problem: "The storage doesn't answer.",
    });

    if (write) report.answers["files.write"] = write;
    await report.run({ kind: "schedule.due", at: MORNING });

    expect(written.get("2026-12-01.md")).toBe("# Two Tasks");
    expect(report.made("notify")).toHaveLength(1);
  });

  it("saves an answer that a run was cut from saving, once the answer is given again", async () => {
    report.data.set(DAY, { state: "answered", text: "# Two Tasks" });

    await answered("answered", "# Two Tasks");

    expect(written.get("2026-12-01.md")).toBe("# Two Tasks");
    expect(report.data.get(DAY)).toEqual({ state: "ready", path: "2026-12-01.md" });
  });

  it("keeps the report there is when it is asked for again and no answer comes", async () => {
    const ready = { state: "ready", path: "2026-12-01.md" };
    report.data.set(DAY, { state: "asked", question: "question-1", kept: ready });

    await answered("failed");

    expect(report.data.get(DAY)).toEqual(ready);
  });

  it("says why there is no report", async () => {
    await report.run({ kind: "schedule.due", at: MORNING });
    await answered("declined");
    expect(report.data.get(DAY)).toEqual({
      state: "not-asked",
      problem: "It was declined before the person was asked.",
    });

    report.data.clear();
    report.answers.ask = refuse("limit", "Its tokens of today are used.");
    await report.run({ kind: "schedule.due", at: MORNING });
    expect(report.data.get(DAY)).toEqual({
      state: "not-asked",
      problem: "Its tokens of today are used.",
    });
  });
});

describe("App watch", () => {
  const APP = "0b0e8a52-9d1c-4b1e-8c39-0e6f4f0b7a11";
  let health: string;
  let log: string;
  let watch: ToolOffice;

  beforeEach(() => {
    health = "healthy";
    log = "";
    let tasks = 0;
    watch = new ToolOffice("app-watch", {
      "installed-apps.list": () => ({
        content: {
          apps: [
            {
              id: APP,
              name: "Shop",
              projectId: "widget",
              projectName: "Widget",
              mark: "production",
              status: true,
              logs: true,
            },
          ],
        },
      }),
      "installed-apps.status": () => ({
        content: { ...readingOf("Up 3 days"), version: "1.2.2", health },
      }),
      "installed-apps.logs": () => ({ content: readingOf(log) }),
      create: () => ({ id: `task-${(tasks += 1)}` }),
    });
  });

  const check = () => watch.run({ kind: "schedule.due" });
  const created = () => watch.made("create").map(({ content }) => content);
  const problems = () =>
    [...watch.data].filter(([name]) => name.startsWith("problem/")).map(([, problem]) => problem);

  it("makes one Bug Task per problem, whatever its times and ids, with the log as a block", async () => {
    log = `2026-12-01T10:00:00Z INFO GET /error answered 200
2026-12-01T10:00:01Z ERROR Order 1841 failed
TypeError: price is undefined
    at pay (pay.js:12:4)
2026-12-01T10:00:02Z WARN Slow answer, no error
{"level":30,"msg":"error page shown"}
{"level":50,"msg":"Mail to customer 7 bounced"}`;
    await check();
    log = `2026-12-01T10:30:01Z ERROR Order 2207 failed\n{"level":50,"msg":"Mail to customer 9 bounced"}`;
    await check();

    expect(created()).toMatchObject([
      { record: "task", kind: "bug", projectId: "widget" },
      { title: "Shop: Mail to customer 7 bounced" },
    ]);
    expect(created()[0]).toMatchObject({
      title: "Shop: ERROR Order 1841 failed",
      description: expect.stringContaining(
        "\n\n    2026-12-01T10:00:01Z ERROR Order 1841 failed\n    TypeError: price is undefined\n        at pay (pay.js:12:4)",
      ) as string,
    });
    expect(problems()).toMatchObject([{ task: "task-1" }, { task: "task-2" }]);
  });

  it("takes a colour and a control character out of what a JSON log says", async () => {
    log = [
      JSON.stringify({ level: "error", msg: "\u001b[31mNo mail\u001b[39m\u0007 today\n" }),
      JSON.stringify({ level: "error", msg: "", code: "NO_DISK" }),
    ].join("\n");

    await check();

    expect(created()).toMatchObject([
      { title: "Shop: No mail today" },
      { title: 'Shop: {"level":"error","msg":"","code":"NO_DISK"}' },
    ]);
  });

  it("takes an app unhealthy again after it was healthy as another problem", async () => {
    health = "unhealthy";
    await check();
    await check();
    expect(created()).toMatchObject([{ title: "Shop: It is unhealthy", priority: "high" }]);

    health = "healthy";
    await check();
    expect(problems()).toEqual([]);
    health = "unhealthy";
    await check();
    expect(created()).toHaveLength(2);
  });

  it("makes at most 5 Tasks a check, and the rest at the next", async () => {
    log = ["mail", "disk", "queue", "login", "stock", "price", "cart"]
      .map((what) => `ERROR No ${what}`)
      .join("\n");

    await check();
    expect(created()).toHaveLength(5);
    await check();
    expect(created()).toHaveLength(7);
  });

  it("keeps why a Task was refused, and tries again at the next check", async () => {
    const create = watch.answers.create;
    log = "ERROR No mail\nERROR No disk";
    watch.answers.create = refuse("limit", "Too many this hour.");
    await check();
    expect(created()).toHaveLength(1);
    expect(problems()).toMatchObject([
      { refusal: "Too many this hour." },
      { words: "ERROR No disk" },
    ]);

    if (create) watch.answers.create = create;
    await check();
    expect(problems()).toMatchObject([{ task: "task-1" }, { task: "task-2" }]);
  });

  it("makes the other apps' Tasks when none may be made in one app's Project", async () => {
    const list = watch.answers["installed-apps.list"];
    watch.answers["installed-apps.list"] = (call) => {
      const answer = list?.(call) as { content: { apps: object[] } };
      const { apps } = answer.content;
      const till = { ...apps[0], id: randomUUID(), name: "Till", projectId: "till" };
      return { content: { apps: [till, ...apps] } };
    };
    const create = watch.answers.create;
    watch.answers.create = (call) => {
      if (call.content.projectId === "till") refuse("wrong-call", "There is no such Project.")();
      return create?.(call);
    };
    log = ["mail", "disk", "queue", "login", "stock"].map((what) => `ERROR No ${what}`).join("\n");

    await check();

    const projects = created().map(({ projectId }) => projectId);
    expect(projects).toEqual(["till", ...Array.from({ length: 5 }, () => "widget")]);
    expect(problems()).toContainEqual(
      expect.objectContaining({ refusal: "There is no such Project." }),
    );
  });

  it("leaves out the exception of an error whose own line the log no longer has", async () => {
    log = `TypeError: price is undefined
    at pay (pay.js:12:4)
2026-12-01T10:00:02Z INFO Paid`;
    await check();
    expect(created()).toEqual([]);

    log = "TypeError: price is undefined\n    at pay (pay.js:12:4)";
    await check();
    expect(created()).toMatchObject([{ title: "Shop: TypeError: price is undefined" }]);
  });

  it("asked first, waits for the user's answer and takes a no for good", async () => {
    let requests = 0;
    watch.answers.create = () => ({ waiting: `request-${(requests += 1)}` });
    log = "ERROR No mail\nERROR No disk";
    await check();
    await check();
    expect(requests).toBe(2);

    const answer = { kind: "request.answered", request: "create" } as const;
    await watch.run({ ...answer, record: "request-1", created: "task-9" });
    await watch.run({ ...answer, record: "request-2", created: null });
    await check();

    expect(problems()).toMatchObject([{ task: "task-9" }, { declined: true }]);
    expect(requests).toBe(2);
  });

  it("forgets a problem not seen for 7 days, only once the app's log is read", async () => {
    const old = { words: "ERROR No mail", seenAt: "2026-01-01T00:00:00.000Z", task: "task-1" };
    watch.data.set(`problem/${APP}/log ERROR No mail`, old);
    const read = watch.answers["installed-apps.logs"];
    watch.answers["installed-apps.logs"] = refuse("not-available", "The Server doesn't answer.");
    await check();
    expect(problems()).toEqual([old]);
    expect(watch.data.get(`app/${APP}`)).toMatchObject({
      notes: ["The log can't be read: The Server doesn't answer."],
    });

    if (read) watch.answers["installed-apps.logs"] = read;
    await check();
    expect(problems()).toEqual([]);
  });
});
