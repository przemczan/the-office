import { LOG_LINES } from "../domain/background-limits.js";
import {
  storableText,
  type ReadKind,
  type RequestCount,
  type RunWork,
} from "../domain/background-run.js";
import type { OfficeRead } from "../domain/office-read.js";
import type { ToolCall, ToolRequest, ToolRequestAnswer } from "../domain/tool-call.js";
import { CreateAskedFirst } from "../domain/tool-create.js";
import type { BackgroundOffice } from "../ports/background-containers.js";
import type { OpenedTool, ToolCalls } from "./tool-calls.js";

const READ_KINDS: Readonly<Record<OfficeRead["call"], ReadKind>> = {
  "read.projects": "projects",
  "read.tasks": "tasks",
  "read.task": "tasks",
  "read.initiatives": "initiatives",
  "read.roadmaps": "roadmaps",
  "read.ideas": "ideas",
  "read.stats": "stats",
  "read.stats-over-time": "stats",
};

/** The Office as one background run reaches it, by `ToolCalls` as a page does, keeping what the record shows. */
export class RunOffice implements BackgroundOffice {
  private readonly lines: string[] = [];
  private linesLeftOut = 0;
  private readonly reads = new Map<ReadKind, number>();
  private readonly requests = new Map<string, RequestCount>();

  constructor(
    private readonly calls: ToolCalls,
    private readonly run: OpenedTool,
  ) {}

  get work(): RunWork {
    return {
      log: [...this.lines],
      logLinesLeftOut: this.linesLeftOut,
      reads: Object.fromEntries(this.reads),
      requests: [...this.requests.values()],
    };
  }

  log(line: string): void {
    if (this.lines.length < LOG_LINES) this.lines.push(storableText(line));
    else this.linesLeftOut += 1;
  }

  async answer(call: ToolCall): Promise<unknown> {
    if (call.call === "fetch") return this.fetch(call);
    const answer = await this.calls.answer(this.run, call);
    // Nobody is there to answer, so it isn't waited for: an event tells of the answer.
    if (answer instanceof CreateAskedFirst) return { waiting: answer.id };
    if (isRead(call)) this.countRead(READ_KINDS[call.call], answer);
    return answer;
  }

  private async fetch(call: Extract<ToolCall, { readonly call: "fetch" }>): Promise<unknown> {
    const { request } = call;
    try {
      const answer = (await this.calls.answer(this.run, call)) as ToolRequestAnswer;
      this.countRequest(request, answer.body.length, false);
      return answer;
    } catch (error) {
      this.countRequest(request, 0, true);
      throw error;
    }
  }

  private countRequest({ address, body }: ToolRequest, received: number, failed: boolean): void {
    // What names no site went to none.
    if (!URL.canParse(address)) return;
    const site = new URL(address).host;
    const before = this.requests.get(site);
    this.requests.set(site, {
      site,
      requests: (before?.requests ?? 0) + 1,
      bytes: (before?.bytes ?? 0) + (body?.length ?? 0) + received,
      failed: (before?.failed ?? 0) + (failed ? 1 : 0),
    });
  }

  private countRead(kind: ReadKind, answer: unknown): void {
    const read = recordsIn(answer as Readonly<Record<string, unknown>>);
    this.reads.set(kind, (this.reads.get(kind) ?? 0) + read);
  }
}

function isRead(call: ToolCall): call is OfficeRead {
  return call.call in READ_KINDS;
}

/** Each read answers its records under one name, as a list or as the one asked for. */
function recordsIn(answer: Readonly<Record<string, unknown>>): number {
  const lists = Object.values(answer).filter((held) => Array.isArray(held));
  if (lists[0]) return lists[0].length;
  return Object.values(answer).some((held) => held !== null) ? 1 : 0;
}
