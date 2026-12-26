import { MessageChannel, type MessagePort } from "node:worker_threads";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OFFICE_JS } from "./office-js.js";

type Answer =
  { readonly answer: unknown } | { readonly refusal: { code: string; message: string } };
interface Call {
  readonly call: string;
  readonly [field: string]: unknown;
}

/** What a tool sees of `office`. */
interface Office {
  readonly data: {
    get(name: string): Promise<unknown>;
    set(name: string, value: unknown): Promise<void>;
    change(name: string, change: (before: unknown) => unknown): Promise<unknown>;
    list(startsWith?: string): Promise<readonly string[]>;
    convert(convert: (values: object, from: number) => unknown): Promise<boolean>;
    onChange(listener: (names: readonly string[] | null) => void): () => void;
  };
  fetch(address: string, options?: RequestInit): Promise<Response>;
  readonly read: {
    projects(): Promise<unknown>;
    tasks(options?: object): Promise<unknown>;
    task(id: string): Promise<unknown>;
    initiatives(): Promise<unknown>;
    roadmaps(): Promise<unknown>;
    ideas(): Promise<unknown>;
    stats(): Promise<unknown>;
    statsOverTime(options?: object): Promise<unknown>;
  };
  readonly create: {
    idea(idea: object): Promise<string>;
    task(task: object): Promise<string>;
  };
}

const ports: MessagePort[] = [];
afterEach(() => {
  for (const port of ports.splice(0)) port.close();
});

/** Runs `office.js` in a frame of its own, with `answers` in The Office's place, one per call. */
function opened(...answers: Answer[]) {
  const calls: Call[] = [];
  const { port1, port2 } = new MessageChannel();
  ports.push(port1, port2);
  port1.on("message", ({ id, call }: { id: number; call: Call }) => {
    calls.push(call);
    port1.postMessage({ id, ...(answers.shift() ?? { answer: {} }) });
  });

  const frame: { office?: Office } = {};
  let listener: ((event: object) => void) | undefined;
  const parent = {
    postMessage: (message: unknown) => {
      expect(message).toEqual({ office: "hello" });
      // Another window's word is no channel.
      listener?.({ source: {}, data: { office: "channel" }, ports: [] });
      listener?.({ source: parent, data: { office: "channel" }, ports: [port2] });
    },
  };
  new Function("globalThis", "parent", "addEventListener", "removeEventListener", OFFICE_JS)(
    frame,
    parent,
    (_type: string, added: (event: object) => void) => (listener = added),
    () => (listener = undefined),
  );
  return { office: frame.office!, calls, tell: (message: object) => port1.postMessage(message) };
}

describe("office.data", () => {
  it("reads and saves values, as JSON holds them", async () => {
    const { office, calls } = opened(
      { answer: { value: 3, revision: 1 } },
      { answer: { saved: true } },
    );

    expect(await office.data.get("count")).toBe(3);
    await office.data.set("day", { at: new Date(0), left: undefined });

    expect(calls).toEqual([
      { call: "data.get", name: "count" },
      { call: "data.set", name: "day", value: { at: "1970-01-01T00:00:00.000Z" } },
    ]);
    await expect(office.data.set("nothing", undefined)).rejects.toThrow("not undefined");
  });

  it("changes a value again when someone else wrote it meanwhile", async () => {
    const { office, calls } = opened(
      { answer: { value: 1, revision: 4 } },
      { answer: { saved: false } },
      { answer: { value: 5, revision: 5 } },
      { answer: { saved: true } },
    );

    expect(await office.data.change("count", (before) => Number(before) + 1)).toBe(6);
    expect(calls.at(-1)).toEqual({ call: "data.set", name: "count", value: 6, ifRevision: 5 });
  });

  it("leaves a value as it is when its change answers nothing", async () => {
    const { office, calls } = opened({ answer: { value: 1, revision: 4 } });

    expect(await office.data.change("count", () => undefined)).toBe(1);
    expect(calls).toEqual([{ call: "data.get", name: "count" }]);
  });

  it("converts the data only when it has an older shape", async () => {
    const convert = vi.fn<(values: object, from: number) => object>((values, from) => ({
      ...values,
      from,
    }));
    const { office, calls } = opened(
      { answer: { needed: true, from: 1, revision: 7, values: { bins: 2 } } },
      { answer: { saved: true } },
      { answer: { needed: false } },
    );

    expect(await office.data.convert(convert)).toBe(true);
    expect(await office.data.convert(convert)).toBe(false);
    expect(convert).toHaveBeenCalledOnce();
    expect(calls[1]).toEqual({ call: "data.convert", revision: 7, values: { bins: 2, from: 1 } });
  });

  it("tells of changes made elsewhere until told to stop", async () => {
    const { office, tell } = opened({ answer: { names: [] } });
    const heard: unknown[] = [];
    const stop = office.data.onChange((names) => heard.push(names));
    await office.data.list();

    tell({ changed: ["bins"] });
    tell({ changed: null });
    await vi.waitFor(() => expect(heard).toEqual([["bins"], null]));
    stop();
    tell({ changed: null });
    await office.data.list();
    expect(heard).toHaveLength(2);
  });

  it("throws a refusal with its code and words", async () => {
    const { office } = opened({ refusal: { code: "limit", message: "Too much." } });
    await expect(office.data.get("a")).rejects.toMatchObject({
      code: "limit",
      message: "Too much.",
    });
  });
});

const answerOf = (status: number, body: Uint8Array): Answer => ({
  answer: {
    status,
    headers: [["content-type", "text/plain"]],
    body: Buffer.from(body).toString("base64"),
    address: "https://example.com/after",
  },
});

describe("office.fetch", () => {
  it("sends any kind of body, and answers a Response", async () => {
    const bytes = Uint8Array.from({ length: 20_000 }, (_, at) => at % 256);
    const { office, calls } = opened(answerOf(201, bytes));

    const response = await office.fetch("https://example.com/", {
      method: "POST",
      headers: { "X-Key": "1" },
      body: new URLSearchParams({ a: "b" }),
    });

    expect(calls[0]).toEqual({
      call: "fetch",
      address: "https://example.com/",
      method: "POST",
      headers: [
        ["content-type", "application/x-www-form-urlencoded;charset=UTF-8"],
        ["x-key", "1"],
      ],
      body: Buffer.from("a=b").toString("base64"),
    });
    expect([response.status, response.url]).toEqual([201, "https://example.com/after"]);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
  });

  it("answers a status that takes no body, and refuses one HTTP doesn't have", async () => {
    const { office } = opened(answerOf(204, new Uint8Array()), answerOf(999, new Uint8Array()));
    expect((await office.fetch("https://example.com/")).status).toBe(204);
    await expect(office.fetch("https://example.com/")).rejects.toMatchObject({ code: "no-answer" });
  });
});

describe("office.read", () => {
  it("asks for each kind of record, and answers it without the call's wrapping", async () => {
    const { office, calls } = opened(
      { answer: { projects: ["a project"] } },
      { answer: { task: null } },
      { answer: { initiatives: ["an initiative"] } },
      { answer: { roadmaps: ["a roadmap"] } },
      { answer: { ideas: ["an idea"] } },
      { answer: { stats: { tasksDone: 1 } } },
    );

    expect(await office.read.projects()).toEqual(["a project"]);
    expect(await office.read.task("t1")).toBeNull();
    expect(await office.read.initiatives()).toEqual(["an initiative"]);
    expect(await office.read.roadmaps()).toEqual(["a roadmap"]);
    expect(await office.read.ideas()).toEqual(["an idea"]);
    expect(await office.read.stats()).toEqual({ tasksDone: 1 });
    expect(calls).toStrictEqual([
      { call: "read.projects" },
      { call: "read.task", id: "t1" },
      { call: "read.initiatives" },
      { call: "read.roadmaps" },
      { call: "read.ideas" },
      { call: "read.stats" },
    ]);
    expect(Object.isFrozen(office.read)).toBe(true);
  });

  it("sends the options given and leaves out the rest", async () => {
    const page = { tasks: ["a task"], next: "more" };
    const none = { answer: { stats: { state: "not-available" } } };
    const { office, calls } = opened(
      { answer: page },
      { answer: page },
      { answer: page },
      none,
      none,
    );

    expect(await office.read.tasks()).toEqual(page);
    await office.read.tasks({ project: "p1", state: undefined, after: "more", call: "data.list" });
    await office.read.tasks({ after: null });
    expect(await office.read.statsOverTime()).toEqual({ state: "not-available" });
    await office.read.statsOverTime({ split: "role" });

    expect(calls).toStrictEqual([
      { call: "read.tasks" },
      { call: "read.tasks", project: "p1", after: "more" },
      { call: "read.tasks" },
      { call: "read.stats-over-time" },
      { call: "read.stats-over-time", split: "role" },
    ]);
  });
});

describe("office.create", () => {
  it("sends what the tool gave, and answers the new record's id", async () => {
    const { office, calls } = opened({ answer: { id: "i1" } }, { answer: { id: "t1" } });

    expect(await office.create.idea({ title: "Export" })).toBe("i1");
    expect(await office.create.task({ title: "Fix", project: "p1", tags: undefined })).toBe("t1");
    expect(calls).toEqual([
      { call: "create.idea", title: "Export", project: null },
      { call: "create.task", title: "Fix", project: "p1" },
    ]);
  });
});
