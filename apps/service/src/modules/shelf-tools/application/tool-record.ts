import { Injectable, type OnModuleInit } from "@nestjs/common";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { RUNS_KEPT_DAYS } from "../domain/background-limits.js";
import type { ToolRun, WholeToolRun } from "../domain/background-run.js";
import { ShelfToolNotFound } from "../domain/shelf-tool-refused.js";
import type { RefusedSiteEntry } from "../domain/refused-site.js";
import {
  oldestRefusalKept,
  type RecordPlace,
  type ToolCreateEntry,
} from "../domain/tool-create.js";
import type { ToolFilesEntry } from "../domain/tool-folder.js";
import type { ToolNotificationEntry } from "../domain/tool-notification.js";
import type { ToolQuestionEntry } from "../domain/tool-question.js";
import type { SecretUseEntry } from "../domain/tool-secret.js";
import type { WorkChangeEntry } from "../domain/tool-work-change.js";
import { AccessGivenRepository, type AccessGivenEntry } from "../ports/access-given-repository.js";
import { BackgroundRepository } from "../ports/background-repository.js";
import { RefusedSitesRepository } from "../ports/refused-sites-repository.js";
import { SecretUsesRepository } from "../ports/secret-uses-repository.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import { ToolCreatesRepository } from "../ports/tool-creates-repository.js";
import { ToolFileChangesRepository } from "../ports/tool-file-changes-repository.js";
import { ToolNotificationsRepository } from "../ports/tool-notifications-repository.js";
import { ToolQuestionsRepository } from "../ports/tool-questions-repository.js";
import { ToolWorkChangesRepository } from "../ports/tool-work-changes-repository.js";

export const OLD_RUNS_SWEEP = "delete old background runs from the tools' records";
export const ACCESS_GIVEN_SWEEP = "delete old access given from the tools' records";
const ENTRIES_A_PAGE = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

export type RecordEntry =
  | { readonly kind: "access"; readonly given: AccessGivenEntry }
  | { readonly kind: "create"; readonly create: ToolCreateEntry }
  | { readonly kind: "files"; readonly changes: ToolFilesEntry }
  | { readonly kind: "notification"; readonly notification: ToolNotificationEntry }
  | { readonly kind: "question"; readonly question: ToolQuestionEntry }
  | { readonly kind: "refused-site"; readonly refusedSite: RefusedSiteEntry }
  | { readonly kind: "run"; readonly run: ToolRun }
  | { readonly kind: "secret"; readonly use: SecretUseEntry }
  | { readonly kind: "work-change"; readonly workChange: WorkChangeEntry };

/** What a tool did, newest first, which nobody edits (spec §2.19, "The record"). */
@Injectable()
export class ToolRecord implements OnModuleInit {
  constructor(
    private readonly tools: ShelfToolRepository,
    private readonly accessGiven: AccessGivenRepository,
    private readonly creates: ToolCreatesRepository,
    private readonly refusedSites: RefusedSitesRepository,
    private readonly secretUses: SecretUsesRepository,
    private readonly fileChanges: ToolFileChangesRepository,
    private readonly notifications: ToolNotificationsRepository,
    private readonly questions: ToolQuestionsRepository,
    private readonly workChanges: ToolWorkChangesRepository,
    private readonly background: BackgroundRepository,
    private readonly schedule: Schedule,
  ) {}

  onModuleInit(): void {
    this.schedule.daily(OLD_RUNS_SWEEP, () =>
      this.background.deleteRunsBefore(
        new Date(this.schedule.now().getTime() - RUNS_KEPT_DAYS * DAY_MS),
      ),
    );
    this.schedule.daily(ACCESS_GIVEN_SWEEP, () =>
      this.accessGiven.deleteBefore(oldestRefusalKept(this.schedule.now())),
    );
  }

  /** A page of it, from after `after`. */
  async page(
    toolId: string,
    after: RecordPlace | undefined,
  ): Promise<{ readonly entries: readonly RecordEntry[]; readonly next: RecordPlace | null }> {
    await this.refuseUnlessOnShelf(toolId);
    // One past the page tells whether another follows, whichever of them it is.
    const [
      accessGiven,
      creates,
      refusedSites,
      secretUses,
      fileChanges,
      notifications,
      questions,
      workChanges,
      runs,
    ] = await Promise.all([
      this.accessGiven.newest(toolId, after, ENTRIES_A_PAGE + 1),
      this.creates.newest(toolId, after, ENTRIES_A_PAGE + 1),
      this.refusedSites.newest(toolId, after, ENTRIES_A_PAGE + 1),
      this.secretUses.newest(toolId, after, ENTRIES_A_PAGE + 1),
      this.fileChanges.newest(toolId, after, ENTRIES_A_PAGE + 1),
      this.notifications.newest(toolId, after, ENTRIES_A_PAGE + 1),
      this.questions.newest(toolId, after, ENTRIES_A_PAGE + 1),
      this.workChanges.newest(toolId, after, ENTRIES_A_PAGE + 1),
      this.background.newest(toolId, after, ENTRIES_A_PAGE + 1),
    ]);
    const read: RecordEntry[] = [
      ...accessGiven.map((given) => ({ kind: "access", given }) as const),
      ...creates.map((create) => ({ kind: "create", create }) as const),
      ...refusedSites.map((refusedSite) => ({ kind: "refused-site", refusedSite }) as const),
      ...secretUses.map((use) => ({ kind: "secret", use }) as const),
      ...fileChanges.map((changes) => ({ kind: "files", changes }) as const),
      ...notifications.map((notification) => ({ kind: "notification", notification }) as const),
      ...questions.map((question) => ({ kind: "question", question }) as const),
      ...workChanges.map((workChange) => ({ kind: "work-change", workChange }) as const),
      ...runs.map((run) => ({ kind: "run", run }) as const),
    ];
    const newest = read.toSorted((one, other) => newestFirst(placeOf(one), placeOf(other)));
    const entries = newest.slice(0, ENTRIES_A_PAGE);
    const last = entries.at(-1);
    return { entries, next: newest.length > ENTRIES_A_PAGE && last ? placeOf(last) : null };
  }

  /** One background run whole, with what it logged. */
  async run(toolId: string, runId: string): Promise<WholeToolRun> {
    await this.refuseUnlessOnShelf(toolId);
    const run = await this.background.run(toolId, runId);
    if (!run) throw new ShelfToolNotFound(runId);
    return run;
  }

  private async refuseUnlessOnShelf(toolId: string): Promise<void> {
    const tool = await this.tools.find(toolId);
    if (!tool || tool.removed) throw new ShelfToolNotFound(toolId);
  }
}

function placeOf(entry: RecordEntry): RecordPlace {
  switch (entry.kind) {
    case "access":
      return { at: entry.given.at, id: entry.given.id };
    case "create":
      return { at: entry.create.at, id: entry.create.id };
    case "refused-site":
      return { at: entry.refusedSite.at, id: entry.refusedSite.id };
    case "files":
      return { at: entry.changes.at, id: entry.changes.id };
    case "notification":
      return { at: entry.notification.at, id: entry.notification.id };
    case "question":
      return { at: entry.question.at, id: entry.question.id };
    case "run":
      return { at: entry.run.startedAt, id: entry.run.id };
    case "secret":
      return { at: entry.use.at, id: entry.use.id };
    case "work-change":
      return { at: entry.workChange.at, id: entry.workChange.id };
  }
}

/** As Postgres orders each kind: by time, and by id for two at the same time. */
function newestFirst(one: RecordPlace, other: RecordPlace): number {
  return other.at.getTime() - one.at.getTime() || (one.id < other.id ? 1 : -1);
}
