import { LOG_LINES } from "../domain/background-limits.js";
import {
  NO_FILE_CHANGES,
  storableText,
  type FileCounts,
  type InstalledAppCount,
  type ReadKind,
  type RequestCount,
  type RunWork,
} from "../domain/background-run.js";
import { isInstalledAppRead, type InstalledAppAnswer } from "../domain/installed-app-read.js";
import type { OfficeRead } from "../domain/office-read.js";
import { isRepositoryRead, type RepositoryAnswer } from "../domain/repository-read.js";
import { siteOf } from "../domain/named-sites.js";
import { OTHER_SITES, recordedSite, SITES_A_RUN } from "../domain/refused-site.js";
import {
  isThreadOrAttachmentRead,
  type ThreadOrAttachmentRead,
} from "../domain/thread-and-attachment-read.js";
import { SiteNotNamed, type ToolCall, type ToolRequestAnswer } from "../domain/tool-call.js";
import type { SecretCount } from "../domain/tool-secret.js";
import { CreateAskedFirst } from "../domain/tool-create.js";
import { QuestionAskedFirst } from "../domain/tool-question.js";
import { WorkChangeAskedFirst } from "../domain/tool-work-change.js";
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

const THREAD_AND_ATTACHMENT_KINDS: Readonly<Record<ThreadOrAttachmentRead["call"], ReadKind>> = {
  "threads.list": "threads",
  "threads.messages": "threads",
  "attachments.list": "attachments",
  "attachments.zip-files": "attachments",
  "attachments.text": "attachments",
  "attachments.file": "attachments",
};

/** The Office as one background run reaches it, by `ToolCalls` as a page does, keeping what the record shows. */
export class RunOffice implements BackgroundOffice {
  private readonly lines: string[] = [];
  private linesLeftOut = 0;
  private readonly reads = new Map<ReadKind, number>();
  private readonly repositories = new Map<string, number>();
  /** By the app's id. */
  private readonly installedApps = new Map<string, InstalledAppCount>();
  private readonly requests = new Map<string, RequestCount>();
  private readonly secrets = new Map<string, SecretCount>();
  private files: FileCounts = NO_FILE_CHANGES;
  private readonly run: OpenedTool;

  constructor(
    private readonly calls: ToolCalls,
    run: OpenedTool,
  ) {
    this.run = { ...run, onSecretUsed: (secret) => this.countSecret(secret) };
  }

  get work(): RunWork {
    return {
      log: [...this.lines],
      logLinesLeftOut: this.linesLeftOut,
      reads: Object.fromEntries(this.reads),
      repositories: [...this.repositories].map(([name, reads]) => ({ name, reads })),
      installedApps: [...this.installedApps.values()],
      requests: [...this.requests.values()],
      secrets: [...this.secrets.values()],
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
    if (
      answer instanceof CreateAskedFirst ||
      answer instanceof QuestionAskedFirst ||
      answer instanceof WorkChangeAskedFirst
    ) {
      return { waiting: answer.id };
    }
    if (isRead(call)) this.countReads(READ_KINDS[call.call], recordsIn(answer));
    if (isThreadOrAttachmentRead(call)) {
      this.countReads(THREAD_AND_ATTACHMENT_KINDS[call.call], threadsOrAttachmentsIn(call, answer));
    }
    if (isRepositoryRead(call)) this.countRepository(answer as RepositoryAnswer);
    if (isInstalledAppRead(call)) this.countInstalledApp(answer as InstalledAppAnswer);
    if (isFilesCall(call)) this.countFile(changeMade(call, answer));
    return answer;
  }

  private countRepository({ repository }: RepositoryAnswer): void {
    this.repositories.set(repository, (this.repositories.get(repository) ?? 0) + 1);
  }

  private countInstalledApp({ app }: InstalledAppAnswer): void {
    if (app === null) return;
    const { id, name, projectName: project } = app;
    const reads = (this.installedApps.get(id)?.reads ?? 0) + 1;
    this.installedApps.set(id, { name, project, reads });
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

  /** By site too, as another version may be used while the run goes on, with the name for another. */
  private countSecret({ name, site }: Omit<SecretCount, "requests">): void {
    const key = JSON.stringify([name, site]);
    const requests = (this.secrets.get(key)?.requests ?? 0) + 1;
    this.secrets.set(key, { name, site, requests });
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

  private countReads(kind: ReadKind, read: number): void {
    this.reads.set(kind, (this.reads.get(kind) ?? 0) + read);
  }
}

function isRead(call: ToolCall): call is OfficeRead {
  return call.call in READ_KINDS;
}

/** Each read answers its records under one name, as a list or as the one asked for. */
function recordsIn(answer: unknown): number {
  const lists = Object.values(answer as object).filter((held) => Array.isArray(held));
  return lists[0]?.length ?? oneIfFound(answer);
}

/** A call by a Thread's or an Attachment's id reads that one, however many messages or files it answers. */
function threadsOrAttachmentsIn({ call }: ThreadOrAttachmentRead, answer: unknown): number {
  return call === "threads.list" || call === "attachments.list"
    ? recordsIn(answer)
    : oneIfFound(answer);
}

function oneIfFound(answer: unknown): number {
  return Object.values(answer as object).some((held) => held !== null) ? 1 : 0;
}
