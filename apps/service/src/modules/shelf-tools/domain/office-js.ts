import { TOOL_EVENT_KINDS } from "./tool-event.js";

/** What one end of the channel has of its own, as the script's text. */
interface ChannelEnd {
  /** Sets `channel`, a promise of the port the calls go over. */
  readonly channel: string;
  /** What only this end's `office` has, and its `log`. */
  readonly calls: string;
  /** The names `calls` gives. */
  readonly names: readonly string[];
}

/** Both ends' `office`: the calls speak the contract's `shelf-tool-calls.ts` over the end's channel. */
const officeScript = ({ channel, calls, names }: ChannelEnd) => `(() => {
  if (globalThis.office) return;

  const refused = ({ code, message }) =>
    Object.assign(new Error(message), { name: "OfficeRefusal", code });

  const waiting = new Map();
  const changeListeners = new Set();
  let lastId = 0;

  const eventListeners = new Map(${JSON.stringify(TOOL_EVENT_KINDS)}.map((kind) => [kind, new Set()]));

  // An event answers once every listener is done with it, which the background part's end waits for.
  const receive = ({ data }) => {
    if ("event" in data) {
      const { event } = data;
      return Promise.all([...eventListeners.get(event.kind)].map(async (listener) => listener(event)));
    }
    if ("changed" in data) {
      for (const listener of changeListeners) listener(data.changed);
      return;
    }
    const call = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.refusal) call?.reject(refused(data.refusal));
    else call?.resolve(data.answer);
  };

${channel}

  const askOffice = async (message) => {
    const port = await channel;
    return new Promise((resolve, reject) => {
      lastId += 1;
      waiting.set(lastId, { resolve, reject });
      port.postMessage({ id: lastId, ...message });
    });
  };
  const send = (call) => askOffice({ call });

  const asJson = (value) => {
    const json = JSON.stringify(value);
    if (json === undefined) throw new TypeError("A saved value is anything JSON holds, not " + typeof value + ".");
    return JSON.parse(json);
  };

  const data = Object.freeze({
    get: async (name) => (await send({ call: "data.get", name })).value,
    set: async (name, value) => {
      await send({ call: "data.set", name, value: asJson(value) });
    },
    change: async (name, change) => {
      for (;;) {
        const { value: before, revision } = await send({ call: "data.get", name });
        const after = await change(before);
        if (after === undefined) return before;
        const value = asJson(after);
        const { saved } = await send({ call: "data.set", name, value, ifRevision: revision });
        if (saved) return value;
      }
    },
    delete: async (name) => {
      await send({ call: "data.delete", name });
    },
    list: async (startsWith = "") => (await send({ call: "data.list", startsWith })).names,
    convert: async (convert) => {
      for (;;) {
        const read = await send({ call: "data.read-to-convert" });
        if (!read.needed) return false;
        const values = asJson(await convert(read.values, read.from));
        const { saved } = await send({ call: "data.convert", revision: read.revision, values });
        if (saved) return true;
      }
    },
    onChange: (listener) => {
      changeListeners.add(listener);
      return () => changeListeners.delete(listener);
    },
  });

  const toBase64 = (bytes) => {
    let text = "";
    for (let at = 0; at < bytes.length; at += 8192) {
      text += String.fromCharCode(...bytes.subarray(at, at + 8192));
    }
    return btoa(text);
  };
  const fromBase64 = (base64) => {
    const text = atob(base64);
    const bytes = new Uint8Array(text.length);
    for (let at = 0; at < text.length; at += 1) bytes[at] = text.charCodeAt(at);
    return bytes;
  };

  const STATUSES_WITHOUT_BODY = [204, 205, 304];

  const fetchByOffice = async (address, { method = "GET", headers, body = null, secret } = {}) => {
    const sent = new Headers(headers);
    let bytes = null;
    if (body !== null) {
      // A Response reads every kind of body a page's own fetch takes, and names its type.
      const packed = new Response(body);
      const type = packed.headers.get("content-type");
      if (type !== null && !sent.has("content-type")) sent.set("content-type", type);
      bytes = new Uint8Array(await packed.arrayBuffer());
    }
    const answer = await send({
      call: "fetch",
      address: String(address),
      method: String(method),
      headers: [...sent],
      body: bytes && toBase64(bytes),
      secret,
    });
    const { status } = answer;
    if (status < 200 || status > 599) {
      throw refused({ code: "no-answer", message: "The address answered with the unknown status " + status + "." });
    }
    const response = new Response(
      STATUSES_WITHOUT_BODY.includes(status) ? null : fromBase64(answer.body),
      { status, headers: answer.headers },
    );
    return Object.defineProperty(response, "url", { value: answer.address });
  };

  const bytesOf = (content) => {
    if (typeof content === "string") return new TextEncoder().encode(content);
    if (content instanceof ArrayBuffer) return new Uint8Array(content);
    if (ArrayBuffer.isView(content)) {
      return new Uint8Array(content.buffer, content.byteOffset, content.byteLength);
    }
    throw new TypeError("A file's content is text or bytes.");
  };

  const files = Object.freeze({
    // Null, the "next" of a last page, asks from the first one, as for the Tasks below.
    list: async (folder = "", { after } = {}) =>
      send({ call: "files.list", folder, after: after ?? undefined }),
    read: async (path, { from, to } = {}) => {
      const file = await send({ call: "files.read", path, from, to });
      return file && { ...file, bytes: fromBase64(file.bytes) };
    },
    write: async (path, content, { changeTag } = {}) =>
      send({ call: "files.write", path, content: toBase64(bytesOf(content)), changeTag }),
    makeFolder: async (path) => {
      await send({ call: "files.make-folder", path });
    },
    move: async (path, toPath, { changeTag } = {}) =>
      send({ call: "files.move", path, toPath, changeTag }),
    delete: async (path, { changeTag } = {}) => {
      await send({ call: "files.delete", path, changeTag });
    },
  });

  const read = async (name, asked = {}) => {
    const given = Object.entries(asked).filter(([, value]) => value !== undefined);
    return send({ ...Object.fromEntries(given), call: "read." + name });
  };

  const readOffice = Object.freeze({
    projects: async () => (await read("projects")).projects,
    tasks: ({ project, initiative, state, after } = {}) =>
      // Null, the "next" of a last page, asks from the first one, as a loop that starts with it does.
      read("tasks", { project, initiative, state, after: after ?? undefined }),
    task: async (id) => (await read("task", { id })).task,
    initiatives: async () => (await read("initiatives")).initiatives,
    roadmaps: async () => (await read("roadmaps")).roadmaps,
    ideas: async () => (await read("ideas")).ideas,
    stats: async () => (await read("stats")).stats,
    statsOverTime: async ({ range, split } = {}) =>
      (await read("stats-over-time", { range, split })).stats,
  });

  const listOf = (name) => async (project, { after, ...asked } = {}) =>
    // Null, the "next" of a last page, asks from the first one, as for the Tasks above.
    send({ ...asJson(asked), call: "repository." + name, project, after: after ?? undefined });

  const repository = Object.freeze({
    releases: listOf("releases"),
    tags: listOf("tags"),
    commits: listOf("commits"),
    pullRequests: listOf("pull-requests"),
    issues: listOf("issues"),
    ciRuns: listOf("ci-runs"),
    files: async (project, folder = "", { ref } = {}) =>
      (await send({ call: "repository.files", project, folder, ref })).entries,
    file: async (project, path, { ref } = {}) => {
      const { file } = await send({ call: "repository.file", project, path, ref });
      return file && { ...file, bytes: fromBase64(file.bytes) };
    },
  });

  const threads = Object.freeze({
    list: async (of) => (await send({ call: "threads.list", of: asJson(of) })).threads,
    messages: async (thread, { after } = {}) =>
      send({ call: "threads.messages", thread, after: after ?? undefined }),
  });

  const attachments = Object.freeze({
    list: async (of) => (await send({ call: "attachments.list", of: asJson(of) })).attachments,
    zipFiles: async (id) => (await send({ call: "attachments.zip-files", id })).files,
    text: async (id, { zipFile, after } = {}) =>
      send({ call: "attachments.text", id, zipFile, after: after ?? undefined }),
    file: async (id) => {
      const { file } = await send({ call: "attachments.file", id });
      return file && { ...file, bytes: fromBase64(file.bytes) };
    },
  });

  const installedApps = Object.freeze({
    list: async () => (await send({ call: "installed-apps.list" })).apps,
    status: async (app) => send({ call: "installed-apps.status", app }),
    logs: async (app) => send({ call: "installed-apps.logs", app }),
  });

  // What isn't given is left to The Office; what it doesn't know, such as a state, it refuses.
  const create = async (record, given) => send({ ...asJson(given), call: "create." + record });

  // From the background nobody is there to answer, so what the user is asked first is told as waiting.
  const made = ({ id, waiting }) => (waiting === undefined ? id : { waiting });

  const createOffice = Object.freeze({
    idea: async ({ project = null, ...idea }) => made(await create("idea", { ...idea, project })),
    task: async (task) => made(await create("task", task)),
  });

  // A change names each field as the tool read it, so The Office refuses one somebody changed since.
  const change = async (of, record, given) => {
    const change = {};
    for (const [field, to] of Object.entries(given ?? {})) {
      if (to === undefined) continue;
      if (record?.[field] === undefined) {
        throw new TypeError("Give the record as office.read answered it: it has no " + JSON.stringify(field) + ".");
      }
      change[field] = { from: record[field], to };
    }
    return made(await send({ call: "change." + of, id: String(record?.id), change: asJson(change) }));
  };

  const changeOffice = Object.freeze({
    task: async (task, given) => change("task", task, given),
    idea: async (idea, given) => change("idea", idea, given),
    dropTask: async (id) => made(await send({ call: "drop.task", id: String(id) })),
    dropIdea: async (id) => made(await send({ call: "drop.idea", id: String(id) })),
  });

  const start = async (id) => made(await send({ call: "start.task", id: String(id) }));

  const ask = async ({ person, question, material = "" }) =>
    made(await send({ call: "ask", person: String(person), question: String(question), material: String(material) }));

  const people = Object.freeze({
    list: async () => (await send({ call: "people.list" })).people,
  });

  const notify = async (text, opens) => {
    await send({ call: "notify", text: String(text), ...(opens !== undefined && { opens: asJson(opens) }) });
  };

  const on = (kind, listener) => {
    const listeners = eventListeners.get(kind);
    if (!listeners) throw new TypeError("The Office has no event " + JSON.stringify(kind) + ".");
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

${calls}

  globalThis.office = Object.freeze({ data, files, fetch: fetchByOffice, read: readOffice, repository, threads, attachments, installedApps, create: createOffice, change: changeOffice, start, ask, people, notify, on, ${names.join(", ")} });
})();
`;

/**
 * `office.js`, an open tool's way to The Office (spec §2.19, "The way in"), as a script or a module:
 * it sets `globalThis.office`. The browser's clipboard is closed to a page of no origin, so `copy`
 * copies a field's selection, which works on a press alone.
 */
export const OFFICE_JS = officeScript({
  channel: `  const channel = new Promise((resolve) => {
    const take = ({ source, data, ports }) => {
      if (source !== parent || data?.office !== "channel") return;
      removeEventListener("message", take);
      ports[0].onmessage = receive;
      resolve(ports[0]);
    };
    addEventListener("message", take);
    parent.postMessage({ office: "hello" }, "*");
  });`,
  calls: `  const openLink = (address) => {
    void channel.then((port) => port.postMessage({ openLink: String(address) }));
  };

  const openFile = async (path) => {
    await askOffice({ openFile: String(path) });
  };

  const openRecord = async (record) => {
    await askOffice({ openRecord: asJson(record) });
  };

  const copy = (text) => {
    const field = document.createElement("textarea");
    const focused = document.activeElement;
    field.value = String(text);
    field.readOnly = true;
    field.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
    document.body.append(field);
    field.select();
    const copied = document.execCommand("copy");
    field.remove();
    if (focused instanceof HTMLElement) focused.focus();
    return copied;
  };

  const log = (...words) => console.log(...words);`,
  names: ["log", "openLink", "openFile", "openRecord", "copy"],
});

/** The background part's `office`, over `officePort`, which its runner gives the script. */
export const BACKGROUND_OFFICE_JS = officeScript({
  channel: `  officePort.onmessage = receive;
  const channel = Promise.resolve(officePort);`,
  calls: `  const log = (...words) => officePort.log(words);`,
  names: ["log"],
});
