import { MessageChannel, type MessagePort } from "node:worker_threads";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BACKGROUND_OFFICE_JS, OFFICE_JS } from "./office-js.js";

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
  readonly files: {
    list(folder?: string, options?: object): Promise<unknown>;
    read(path: string, range?: object): Promise<{ readonly bytes: Uint8Array } | null>;
    write(path: string, content: unknown, options?: object): Promise<unknown>;
    makeFolder(path: string): Promise<void>;
    move(path: string, toPath: string, options?: object): Promise<unknown>;
    delete(path: string, options?: object): Promise<void>;
  };
  openFile(path: string): Promise<void>;
  fetch(address: string, options?: RequestInit & { readonly secret?: string }): Promise<Response>;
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
  readonly repository: Readonly<
    Record<
      "releases" | "tags" | "commits" | "pullRequests" | "issues" | "ciRuns",
      (project: string, options?: object) => Promise<unknown>
    >
  > & {
    files(project: string, folder?: string, options?: object): Promise<unknown>;
    file(
      project: string,
      path: string,
      options?: object,
    ): Promise<{ readonly bytes: Uint8Array } | null>;
  };
  readonly threads: {
    list(of: object): Promise<unknown>;
    messages(thread: string, options?: object): Promise<unknown>;
  };
  readonly attachments: {
    list(of: object): Promise<unknown>;
    zipFiles(id: string): Promise<unknown>;
    text(id: string, options?: object): Promise<unknown>;
    file(id: string): Promise<{ readonly bytes: Uint8Array } | null>;
  };
  readonly installedApps: {
    list(): Promise<unknown>;
    status(app: string): Promise<unknown>;
    logs(app: string): Promise<unknown>;
  };
  ask(asked: object): Promise<unknown>;
  readonly people: { list(): Promise<unknown> };
  readonly create: {
    idea(idea: object): Promise<string>;
    task(task: object): Promise<string>;
  };
  readonly change: {
    task(task: object, change: object): Promise<unknown>;
    idea(idea: object, change: object): Promise<unknown>;
    dropTask(id: string): Promise<unknown>;
    dropIdea(id: string): Promise<unknown>;
  };
  start(id: string): Promise<unknown>;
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
  port1.on("message", ({ id, call, ...rest }: { id: number; call?: Call }) => {
    calls.push(call ?? (rest as Call));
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

  it("names the secret The Office adds, and none when the tool names none", async () => {
    const { office, calls } = opened(
      answerOf(204, new Uint8Array()),
      answerOf(204, new Uint8Array()),
    );
    await office.fetch("https://example.com/", { secret: "Prices key" });
    await office.fetch("https://example.com/");
    expect(calls.map(({ secret }) => secret)).toEqual(["Prices key", undefined]);
  });

  it("answers a status that takes no body, and refuses one HTTP doesn't have", async () => {
    const { office } = opened(answerOf(204, new Uint8Array()), answerOf(999, new Uint8Array()));
    expect((await office.fetch("https://example.com/")).status).toBe(204);
    await expect(office.fetch("https://example.com/")).rejects.toMatchObject({ code: "no-answer" });
  });
});

describe("office.files", () => {
  it("lists a folder a page at a time, the tool's own when none is named", async () => {
    const page = { entries: [], next: null };
    const { office, calls } = opened({ answer: page }, { answer: page }, { answer: null });

    expect(await office.files.list()).toEqual(page);
    await office.files.list("reports", { after: "more" });
    expect(await office.files.list("gone", { after: null })).toBeNull();

    expect(calls).toEqual([
      { call: "files.list", folder: "" },
      { call: "files.list", folder: "reports", after: "more" },
      { call: "files.list", folder: "gone" },
    ]);
  });

  it("writes text and any bytes, and reads bytes back", async () => {
    const text = "Zażółć ✓";
    const bytes = Uint8Array.from({ length: 10 * 1024 * 1024 }, (_, at) => at % 251);
    const saved = { answer: { changeTag: "t2" } };
    const { office, calls } = opened(saved, saved, saved, saved, {
      answer: { bytes: Buffer.from(bytes).toString("base64"), size: bytes.length, changeTag: "t2" },
    });

    expect(await office.files.write("a.md", text)).toEqual({ changeTag: "t2" });
    await office.files.write("b", bytes, { changeTag: "t1" });
    await office.files.write("c", bytes.buffer.slice(0, 3));
    await office.files.write("d", new Uint16Array(bytes.buffer, 2, 2));
    const file = await office.files.read("b", { from: 0, to: bytes.length });

    const sent = calls.slice(0, 4).map(({ content }) => Buffer.from(String(content), "base64"));
    expect(sent[0]?.toString()).toBe(text);
    expect(sent[1]?.equals(bytes)).toBe(true);
    expect([...(sent[2] ?? [])]).toEqual([0, 1, 2]);
    expect([...(sent[3] ?? [])]).toEqual([2, 3, 4, 5]);
    expect(calls[1]).toMatchObject({ call: "files.write", path: "b", changeTag: "t1" });
    expect(calls[4]).toEqual({ call: "files.read", path: "b", from: 0, to: bytes.length });
    expect(file).toMatchObject({ size: bytes.length, changeTag: "t2" });
    expect(Buffer.from(file!.bytes).equals(bytes)).toBe(true);
    await expect(office.files.write("e", { a: 1 })).rejects.toThrow("text or bytes");
  });

  it("answers null for a file that isn't there, and nothing for what has no answer", async () => {
    const none = { answer: null };
    const { office, calls } = opened(none, none, { answer: { changeTag: null } }, none);

    expect(await office.files.read("gone")).toBeNull();
    expect(await office.files.makeFolder("reports")).toBeUndefined();
    expect(await office.files.move("a", "b", { changeTag: "t1" })).toEqual({ changeTag: null });
    expect(await office.files.delete("b", { changeTag: "t2" })).toBeUndefined();

    expect(calls).toEqual([
      { call: "files.read", path: "gone" },
      { call: "files.make-folder", path: "reports" },
      { call: "files.move", path: "a", toPath: "b", changeTag: "t1" },
      { call: "files.delete", path: "b", changeTag: "t2" },
    ]);
  });

  it("opens a file for the user from the page alone, and says when it didn't", async () => {
    const refusal = { code: "wrong-call", message: "On a press alone." };
    const { office, calls } = opened({ answer: null }, { refusal });

    expect(await office.openFile("a.md")).toBeUndefined();
    await expect(office.openFile("a.md")).rejects.toMatchObject(refusal);
    expect(calls[0]).toEqual({ openFile: "a.md" });
    expect(BACKGROUND_OFFICE_JS).toContain("files.write");
    expect(BACKGROUND_OFFICE_JS).not.toContain("openFile");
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

describe("office.change and office.start", () => {
  it("names each field as the tool read it, and answers the record's id, or that it waits for the user", async () => {
    const { office, calls } = opened(
      { answer: { id: "t1" } },
      { answer: { waiting: "r1" } },
      { answer: { id: "i1" } },
      { answer: { id: "t1" } },
    );
    const task = { id: "t1", title: "Fix", priority: "normal", tags: ["late"] };

    expect(await office.change.task(task, { priority: "high", tags: [], title: undefined })).toBe(
      "t1",
    );
    expect(await office.change.dropTask("t1")).toEqual({ waiting: "r1" });
    expect(await office.change.dropIdea("i1")).toBe("i1");
    expect(await office.start("t1")).toBe("t1");
    const change = { priority: { from: "normal", to: "high" }, tags: { from: ["late"], to: [] } };
    expect(calls).toEqual([
      { call: "change.task", id: "t1", change },
      { call: "drop.task", id: "t1" },
      { call: "drop.idea", id: "i1" },
      { call: "start.task", id: "t1" },
    ]);
  });

  it("sends no change of a field the record it was given doesn't have", async () => {
    const { office, calls } = opened();
    await expect(
      office.change.idea({ id: "i1", title: "Export" }, { notes: "All" }),
    ).rejects.toThrow('it has no "notes"');
    expect(calls).toEqual([]);
  });
});

describe("office.ask and office.people", () => {
  it("lists who can be asked, and answers the question's id, or that it waits for the user", async () => {
    const andy = { id: "cto", name: "Andy" };
    const { office, calls } = opened(
      { answer: { people: [andy] } },
      { answer: { id: "q1" } },
      { answer: { waiting: "q2" } },
    );

    expect(await office.people.list()).toEqual([andy]);
    expect(await office.ask({ person: "cto", question: "Why?", material: "A log." })).toBe("q1");
    expect(await office.ask({ person: "cto", question: "Why?" })).toEqual({ waiting: "q2" });
    expect(calls).toEqual([
      { call: "people.list" },
      { call: "ask", person: "cto", question: "Why?", material: "A log." },
      { call: "ask", person: "cto", question: "Why?", material: "" },
    ]);
  });
});

describe("office.threads and office.attachments", () => {
  it("lists a record's Threads, and reads on where the page before ended", async () => {
    const page = { messages: [], next: "m2" };
    const { office, calls } = opened(
      { answer: { threads: null } },
      { answer: page },
      { answer: page },
    );
    const of = { kind: "task", id: "t1" };

    expect(await office.threads.list(of)).toBeNull();
    expect(await office.threads.messages("th1", { after: null })).toEqual(page);
    await office.threads.messages("th1", { after: "m2" });

    expect(calls).toStrictEqual([
      { call: "threads.list", of },
      { call: "threads.messages", thread: "th1", after: undefined },
      { call: "threads.messages", thread: "th1", after: "m2" },
    ]);
  });

  it("reads an Attachment's text, its zip's files and its bytes", async () => {
    const { office, calls } = opened(
      { answer: { attachments: ["a file"] } },
      { answer: { files: null } },
      { answer: { text: "Hi", next: null } },
      { answer: { file: { bytes: "SGk=", size: 2 } } },
      { answer: { file: null } },
    );
    const of = { kind: "idea", id: "i1" };

    expect(await office.attachments.list(of)).toEqual(["a file"]);
    expect(await office.attachments.zipFiles("a1")).toBeNull();
    expect(await office.attachments.text("a1", { zipFile: "b.md", after: null })).toEqual({
      text: "Hi",
      next: null,
    });
    const file = await office.attachments.file("a1");
    expect(new TextDecoder().decode(file?.bytes)).toBe("Hi");
    expect(await office.attachments.file("a2")).toBeNull();

    expect(calls).toStrictEqual([
      { call: "attachments.list", of },
      { call: "attachments.zip-files", id: "a1" },
      { call: "attachments.text", id: "a1", zipFile: "b.md", after: undefined },
      { call: "attachments.file", id: "a1" },
      { call: "attachments.file", id: "a2" },
    ]);
  });
});

describe("office.installedApps", () => {
  it("lists the apps, and reads one's status and logs by its id", async () => {
    const reading = { readAt: "2026-12-26T10:00:00.000Z", output: "ok" };
    const { office, calls } = opened(
      { answer: { apps: [] } },
      { answer: reading },
      { answer: reading },
    );

    expect(await office.installedApps.list()).toEqual([]);
    expect(await office.installedApps.status("app-1")).toEqual(reading);
    expect(await office.installedApps.logs("app-1")).toEqual(reading);

    expect(calls).toEqual([
      { call: "installed-apps.list" },
      { call: "installed-apps.status", app: "app-1" },
      { call: "installed-apps.logs", app: "app-1" },
    ]);
  });
});

describe("office.repository", () => {
  it("lists by a Project, and passes only the options given", async () => {
    const page = { releases: [], next: null };
    const answer = { answer: page };
    const { office, calls } = opened(answer, answer, answer, answer, answer, answer);

    expect(await office.repository.releases("p1")).toEqual(page);
    await office.repository.tags("p1", { after: null });
    await office.repository.commits("p1", { ref: "main", path: "docs", after: "2" });
    await office.repository.pullRequests("p1", { state: "all" });
    await office.repository.issues("p1", { state: undefined });
    await office.repository.ciRuns("p1", { branch: "main" });

    expect(calls).toEqual([
      { call: "repository.releases", project: "p1" },
      { call: "repository.tags", project: "p1" },
      { call: "repository.commits", project: "p1", ref: "main", path: "docs", after: "2" },
      { call: "repository.pull-requests", project: "p1", state: "all" },
      { call: "repository.issues", project: "p1" },
      { call: "repository.ci-runs", project: "p1", branch: "main" },
    ]);
  });

  it("answers a folder's list and a file's bytes, or null for none", async () => {
    const file = { bytes: Buffer.from("# Radar").toString("base64"), size: 7 };
    const { office, calls } = opened(
      { answer: { entries: [] } },
      { answer: { file } },
      { answer: { file: null } },
    );

    expect(await office.repository.files("p1")).toEqual([]);
    const read = await office.repository.file("p1", "README.md", { ref: "v1" });
    expect(new TextDecoder().decode(read!.bytes)).toBe("# Radar");
    expect(await office.repository.file("p1", "gone.md")).toBeNull();

    expect(calls).toEqual([
      { call: "repository.files", project: "p1", folder: "" },
      { call: "repository.file", project: "p1", path: "README.md", ref: "v1" },
      { call: "repository.file", project: "p1", path: "gone.md" },
    ]);
  });
});
