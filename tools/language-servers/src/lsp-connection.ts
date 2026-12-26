import type { Readable, Writable } from "node:stream";

const HEADER_END = "\r\n\r\n";
const CONTENT_LENGTH = /Content-Length: *(\d+)/i;

export interface Reply {
  readonly error?: unknown;
}

interface Message extends Reply {
  readonly id?: number | string | null;
  readonly method?: string;
}

/** The client's side of LSP's base protocol: JSON-RPC messages, each led by its length. */
export class LspConnection {
  readonly #input: Writable;
  readonly #waiting = new Map<number, (reply: Reply) => void>();
  #unread: Buffer = Buffer.alloc(0);
  #lastId = 0;

  constructor(input: Writable, output: Readable) {
    this.#input = input;
    output.on("data", (chunk: Buffer) => this.#read(chunk));
  }

  /** Resolves with the server's reply, and never when none comes. */
  request(method: string, params?: object): Promise<Reply> {
    const id = ++this.#lastId;
    return new Promise((resolve) => {
      this.#waiting.set(id, resolve);
      this.#send({ id, method, params });
    });
  }

  notify(method: string, params?: object): void {
    this.#send({ method, params });
  }

  /** Closes the server's input: the Kotlin server ends only then, not on `exit` alone. */
  close(): void {
    this.#input.end();
  }

  #send(message: object): void {
    this.#input.write(frame(message));
  }

  #read(chunk: Buffer): void {
    this.#unread = Buffer.concat([this.#unread, chunk]);
    for (;;) {
      const headerEnd = this.#unread.indexOf(HEADER_END);
      if (headerEnd === -1) return;
      const bodyStart = headerEnd + HEADER_END.length;
      const length = CONTENT_LENGTH.exec(this.#unread.toString("latin1", 0, headerEnd))?.[1];
      const bodyEnd = bodyStart + Number(length ?? 0);
      if (this.#unread.length < bodyEnd) return;
      const body = this.#unread.toString("utf8", bodyStart, bodyEnd);
      this.#unread = this.#unread.subarray(bodyEnd);
      if (length !== undefined) this.#receive(body);
    }
  }

  #receive(body: string): void {
    const message = parsed(body);
    // The server numbers its own requests, so only a message without a method is a reply.
    if (message === undefined || message.method !== undefined) return;
    if (typeof message.id !== "number") return;
    this.#waiting.get(message.id)?.(message);
    this.#waiting.delete(message.id);
  }
}

/** A JSON-RPC message as it goes over the wire. */
export function frame(message: object): string {
  const body = JSON.stringify({ jsonrpc: "2.0", ...message });
  return `Content-Length: ${Buffer.byteLength(body)}${HEADER_END}${body}`;
}

/** The message, or undefined when it isn't JSON, which counts as no reply. */
function parsed(body: string): Message | undefined {
  try {
    return JSON.parse(body) as Message;
  } catch {
    return undefined;
  }
}
