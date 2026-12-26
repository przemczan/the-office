/**
 * `office.js`, the tool's way to The Office (spec §2.19, "The way in"), as a script or a module:
 * it sets `globalThis.office`. Its calls go over the channel The Office's page hands it, and speak
 * the contract's `shelf-tool-calls.ts`. The browser's clipboard is closed to a page of no origin, so
 * `copy` copies a field's selection, which works on a press alone.
 */
export const OFFICE_JS = `(() => {
  if (globalThis.office) return;

  const refused = ({ code, message }) =>
    Object.assign(new Error(message), { name: "OfficeRefusal", code });

  const waiting = new Map();
  const changeListeners = new Set();
  let lastId = 0;

  const receive = ({ data }) => {
    if ("changed" in data) {
      for (const listener of changeListeners) listener(data.changed);
      return;
    }
    const call = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.refusal) call?.reject(refused(data.refusal));
    else call?.resolve(data.answer);
  };

  const channel = new Promise((resolve) => {
    const take = ({ source, data, ports }) => {
      if (source !== parent || data?.office !== "channel") return;
      removeEventListener("message", take);
      ports[0].onmessage = receive;
      resolve(ports[0]);
    };
    addEventListener("message", take);
    parent.postMessage({ office: "hello" }, "*");
  });

  const send = async (call) => {
    const port = await channel;
    return new Promise((resolve, reject) => {
      lastId += 1;
      waiting.set(lastId, { resolve, reject });
      port.postMessage({ id: lastId, call });
    });
  };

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
        const value = asJson(await change(before));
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

  const fetchByOffice = async (address, { method = "GET", headers, body = null } = {}) => {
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

  // What isn't given is left to The Office; what it doesn't know, such as a state, it refuses.
  const create = async (record, given) => send({ ...asJson(given), call: "create." + record });

  const createOffice = Object.freeze({
    idea: async ({ project = null, ...idea }) => (await create("idea", { ...idea, project })).id,
    task: async (task) => (await create("task", task)).id,
  });

  const openLink = (address) => {
    void channel.then((port) => port.postMessage({ openLink: String(address) }));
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

  globalThis.office = Object.freeze({ data, fetch: fetchByOffice, read: readOffice, create: createOffice, openLink, copy });
})();
`;
