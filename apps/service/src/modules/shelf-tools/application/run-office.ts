import { LOG_LINES } from "../domain/background-limits.js";
import {
  NO_FILE_CHANGES,
  storableText,
  type FileCounts,
  type ReadKind,
  type RequestCount,
  type RunWork,
} from "../domain/background-run.js";
import { isInstalledAppRead, type InstalledAppAnswer } from "../domain/installed-app-read.js";
import type { OfficeRead } from "../domain/office-read.js";
import { isRepositoryRead, type RepositoryAnswer } from "../domain/repository-read.js";
import { siteOf } from "../domain/named-sites.js";
import { OTHER_SITES, recordedSite, SITES_A_RUN } from "../domain/refused-site.js";
import { SiteNotNamed, type ToolCall, type ToolRequestAnswer } from "../domain/tool-call.js";
import { CreateAskedFirst } from "../domain/tool-create.js";
import { changeMade, isFilesCall } from "../domain/tool-file.js";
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
  private readonly repositories = new Map<string, number>();
  private readonly installedApps = new Map<string, number>();
  private readonly requests = new Map<string, RequestCount>();
  private files: FileCounts = NO_FILE_CHANGES;

  constructor(
    private readonly calls: ToolCalls,
    private readonly run: OpenedTool,
  ) {}

  get work(): RunWork {
    return {
      log: [...this.lines],
      logLinesLeftOut: this.linesLeftOut,
      reads: Object.fromEntries(this.reads),
      repositories: [...this.repositories].map(([name, reads]) => ({ name, reads })),
      installedApps: [...this.installedApps].map(([name, reads]) => ({ name, reads })),
      requests: [...this.requests.values()],
      files: this.files,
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
    if (isRepositoryRead(call)) this.countRepository(answer as RepositoryAnswer);
    if (isInstalledAppRead(call)) this.countInstalledApp(answer as InstalledAppAnswer);
    if (isFilesCall(call)) this.countFile(changeMade(call, answer));
    return answer;
  }

  private countRepository({ repository }: RepositoryAnswer): void {
    this.repositories.set(repository, (this.repositories.get(repository) ?? 0) + 1);
  }

  private countInstalledApp({ appName }: InstalledAppAnswer): void {
    if (appName === null) return;
    this.installedApps.set(appName, (this.installedApps.get(appName) ?? 0) + 1);
  }

  private countFile(change: keyof FileCounts | undefined): void {
    if (change) this.files = { ...this.files, [change]: this.files[change] + 1 };
  }

  private async fetch(call: Extract<ToolCall, { readonly call: "fetch" }>): Promise<unknown> {
    const { address, body } = call.request;
    // What names no site went to none.
    const site = URL.canParse(address) ? siteOf(new URL(address)) : undefined;
    const sent = body?.length ?? 0;
    try {
      const answer = (await this.calls.answer(this.run, call)) as ToolRequestAnswer;
      if (site !== undefined) this.countRequest(site, { bytes: sent + answer.body.length });
      return answer;
    } catch (error) {
      const refused = error instanceof SiteNotNamed ? error.site : undefined;
      if (refused !== undefined) this.countRequest(refused, { bytes: 0, failed: 1, refused: 1 });
      // The site that redirected to a refused one was asked, and gave no answer the tool may use.
      if (site !== undefined && site !== refused) {
        this.countRequest(site, { bytes: sent, failed: 1 });
      }
      throw error;
    }
  }

  private countRequest(
    asked: string,
    { bytes, failed = 0, refused = 0 }: { bytes: number; failed?: number; refused?: number },
  ): void {
    const name = recordedSite(asked);
    const site = this.requests.has(name) || this.requests.size < SITES_A_RUN ? name : OTHER_SITES;
    const before = this.requests.get(site);
    this.requests.set(site, {
      site,
      requests: (before?.requests ?? 0) + 1,
      bytes: (before?.bytes ?? 0) + bytes,
      failed: (before?.failed ?? 0) + failed,
      refused: (before?.refused ?? 0) + refused,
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
