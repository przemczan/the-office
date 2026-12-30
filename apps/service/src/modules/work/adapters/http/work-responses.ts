import { taskAutoMode } from "../../domain/auto-mode.js";
import type {
  ArchivedInitiativesPage as ArchivedInitiativesPageResponse,
  Attachment as AttachmentResponse,
  AttachmentOwner as AttachmentOwnerResponse,
  CheckYourselfList as CheckYourselfListResponse,
  Author as AuthorResponse,
  Creator as CreatorResponse,
  EngineUsageEstimate as EngineUsageEstimateResponse,
  FireAlarm as FireAlarmResponse,
  History as HistoryResponse,
  Idea as IdeaResponse,
  Initiative as InitiativeResponse,
  PullRequestEnd as PullRequestEndResponse,
  PullRequestEndedBy as PullRequestEndedByResponse,
  MovedInQueue as MovedInQueueResponse,
  QueuedTask as QueuedTaskResponse,
  Readiness as ReadinessResponse,
  SavedDropReason as SavedDropReasonResponse,
  SavedView as SavedViewResponse,
  SearchResults as SearchResultsResponse,
  Task as TaskResponse,
  TaskSummary as TaskSummaryResponse,
  ToolRef as ToolRefResponse,
  UsageEstimate as UsageEstimateResponse,
  UsageSettings as UsageSettingsResponse,
  UsageToday as UsageTodayResponse,
} from "@the-office/contracts";
import { FILES_SPACE_CHANGES, type FilesSpaceChange } from "@the-office/contracts";
import type { UsageToday } from "../../application/daily-caps.js";
import type { SearchResults } from "../../application/search-service.js";
import { toFilesSpaceLinkStateResponse } from "./files-space-link-responses.js";
import type { AttachmentOwner } from "../../domain/attachment.js";
import type { ListedAttachment } from "../../domain/listed-attachments.js";
import type { Author, Creator, ToolRef } from "../../domain/author.js";
import type { CheckYourselfStatement } from "../../domain/check-yourself.js";
import type { FireAlarm } from "../../domain/fire-alarm.js";
import type { Idea } from "../../domain/idea.js";
import {
  initiativeProjectIds,
  latestPlanningThread,
  pipelineIn,
  type Initiative,
} from "../../domain/initiative.js";
import {
  ARCHIVE_PAGE_SIZE,
  type ArchivePage,
  type ArchiveSearch,
} from "../../domain/initiative-archive.js";
import type { MovedInQueue } from "../../application/queue-service.js";
import type { QueuedTask } from "../../domain/queue.js";
import type { HistoryEntry } from "../../domain/record-edits.js";
import { stateChangeCauseWords, type StateChangeCause } from "../../domain/state-change.js";
import type { SavedDropReason } from "../../domain/saved-drop-reason.js";
import type { SavedView } from "../../domain/saved-view.js";
import { initiativeBranchOf } from "../../domain/short-name.js";
import type { Task, TaskSummary } from "../../domain/task.js";
import { isArchived } from "../../domain/task-archive.js";
import { commitMessageOf } from "../../domain/task-commit-message.js";
import type { ReadinessLine } from "../../domain/task-states.js";
import type { PullRequestEnd, PullRequestEndedBy } from "../../domain/task-pull-request.js";
import type { EngineUsage, UsageEstimate, UsageMeasure } from "../../domain/usage-estimate.js";
import type { UsageSettings } from "../../domain/usage-settings.js";

export function toIdeaResponse(idea: Idea): IdeaResponse {
  return {
    id: idea.id,
    title: idea.title,
    notes: idea.notes,
    projectId: idea.projectId ?? null,
    state: idea.state,
    taskId: idea.taskId ?? null,
    initiativeId: idea.initiativeId ?? null,
    foundWhileWorkingOn: idea.foundWhileWorkingOn ?? null,
    capturedBy: toCreatorResponse(idea.capturedBy),
    capturedAt: idea.capturedAt.toISOString(),
    droppedAt: idea.droppedAt?.toISOString() ?? null,
  };
}

/** The "Before Ready" checklist, each line met once nothing is left of it. */
export function toReadinessResponse(lines: readonly ReadinessLine[]): ReadinessResponse {
  return {
    lines: lines.map(({ part, label, problems }) => ({
      part,
      label,
      met: problems.length === 0,
      problems: [...problems],
    })),
  };
}

/** With the Projects of its Tasks, `tasks` being the Initiative's, or their counts, in their order. */
export function toInitiativeResponse(
  initiative: Initiative,
  tasks: readonly { readonly projectId: string }[],
): InitiativeResponse {
  return {
    id: initiative.id,
    name: initiative.name,
    outcome: initiative.outcome,
    state: initiative.state,
    originIdeaId: initiative.originIdeaId ?? null,
    projectIds: initiativeProjectIds(tasks),
    createdBy: toAuthorResponse(initiative.createdBy),
    createdAt: initiative.createdAt.toISOString(),
    endedAt: initiative.endedAt?.toISOString() ?? null,
    archivedAt: initiative.archivedAt?.toISOString() ?? null,
    pausedAt: initiative.pausedAt?.toISOString() ?? null,
    planningThreadId: latestPlanningThread(initiative)?.threadId ?? null,
    autoMode: initiative.autoMode,
    pipelines: initiativeProjectIds(tasks).map((projectId) => ({
      projectId,
      pipelineId: pipelineIn(initiative, projectId) ?? null,
    })),
    shortName: initiative.shortName ?? null,
    branches: initiativeBranchesOf(initiative),
    engineOverride: initiative.engineOverride,
  };
}

/** Each Project's Initiative's branch, named by the Short name it was made under. */
function initiativeBranchesOf(initiative: Initiative): InitiativeResponse["branches"] {
  const { shortName } = initiative;
  if (shortName === undefined) return [];
  return initiative.branches.map(({ projectId, madeAt }) => ({
    projectId,
    branch: initiativeBranchOf(shortName),
    madeAt: madeAt.toISOString(),
  }));
}

/** A page of the Archive, each Initiative with its final count from its Tasks. */
export function toArchivedInitiativesPageResponse(
  { initiatives, counts }: ArchivePage,
  { state, page }: Pick<ArchiveSearch, "state" | "page">,
): ArchivedInitiativesPageResponse {
  return {
    initiatives: initiatives.map(({ initiative, tasks }) => {
      const counted = tasks.filter((task) => task.state !== "dropped");
      return {
        ...toInitiativeResponse(initiative, tasks),
        tasksDone: counted.filter((task) => task.state === "done").length,
        tasksCounted: counted.length,
      };
    }),
    page,
    pageSize: ARCHIVE_PAGE_SIZE,
    total: state === "all" ? counts.done + counts.dropped : counts[state],
    counts: { ...counts },
  };
}

/** The Initiative's settings a Task's answer needs, which `TaskResponses` reads. */
export type TaskInitiativeSettings = Pick<Initiative, "engineOverride" | "autoMode">;

/**
 * With its Initiative's engine override and Auto mode, which apply while it has none of its own
 * (`TaskResponses` reads them): undefined for a Task in no Initiative.
 */
export function toTaskResponse(
  task: Task,
  initiative: TaskInitiativeSettings | undefined,
): TaskResponse {
  return {
    ...toTaskSummaryResponse(task, initiative),
    description: task.description,
    plan: task.plan,
    definitionOfDone: [...task.definitionOfDone],
    commitMessage: commitMessageOf(task),
    commitMessageWritten: task.commitMessage !== "",
    proposedPipeline: task.proposedPipeline ? { ...task.proposedPipeline } : null,
  };
}

/** What the board and the lists read of a Task, without its long texts, as `toTaskResponse`. */
export function toTaskSummaryResponse(
  task: TaskSummary,
  initiative: TaskInitiativeSettings | undefined,
): TaskSummaryResponse {
  const autoMode = taskAutoMode(task, initiative);
  return {
    id: task.id,
    title: task.title,
    projectId: task.projectId,
    state: task.state,
    pausedBy: task.pausedBy ?? null,
    resumesAt: task.resumesAt?.toISOString() ?? null,
    engineStandIns: task.engineStandIns.map((standIn) => ({ ...standIn })),
    priority: task.priority,
    tags: [...task.tags],
    planConfirmed: task.planConfirmed,
    filesToChange: [...task.filesToChange],
    estimatedTokens: task.estimatedTokens ?? null,
    definitionOfDoneConfirmed: task.definitionOfDoneConfirmed,
    commitMessagePublishedAt: task.commitMessagePublishedAt?.toISOString() ?? null,
    pipelineId: task.pipelineId ?? null,
    autoMode: autoMode.on,
    ownAutoMode: task.ownAutoMode,
    autoModeFrom: autoMode.from,
    initiativePlanningThreadId: task.initiativePlanningThreadId ?? null,
    markedPlanned: task.markedPlanned,
    hasPlanningThread: task.hasPlanningThread,
    blockedBy: [...task.blockedBy],
    originIdeaId: task.originIdeaId ?? null,
    initiativeId: task.initiativeId ?? null,
    madeFor: task.madeFor ?? null,
    resolvesTaskId: task.resolvesTaskId ?? null,
    targetBranch: task.targetBranch ?? null,
    publishBranch:
      task.publishBranch === undefined ||
      task.sourceBranch === undefined ||
      task.targetBranch === undefined
        ? null
        : {
            sourceBranch: task.sourceBranch,
            targetBranch: task.targetBranch,
            action: task.publishBranch.action,
            commits: task.publishBranch.commits,
            skippedStageKeys: [...task.publishBranch.skippedStageKeys],
          },
    routineRun: task.routineRun
      ? {
          routineId: task.routineRun.routineId,
          title: task.routineRun.title,
          number: task.routineRun.number,
          publishing: task.routineRun.publishing,
        }
      : null,
    fromTry: task.fromTry
      ? { ...task.fromTry, experimentId: task.fromTry.experimentId ?? null }
      : null,
    projectMoves: task.projectMoves.map((move) => ({
      from: move.from,
      to: move.to,
      at: move.at.toISOString(),
      by: toAuthorResponse(move.by),
    })),
    createdBy: task.createdByTheOffice ? { kind: "office" } : toCreatorResponse(task.createdBy),
    createdAt: task.createdAt.toISOString(),
    archivedAt: task.archivedAt?.toISOString() ?? null,
    endedAt: task.endedAt?.toISOString() ?? null,
    pullRequestEnd: task.pullRequestEnd ? toPullRequestEndResponse(task.pullRequestEnd) : null,
    kind: task.kind,
    causedBy: task.causedBy ?? null,
    foundInVersion: task.foundInVersion ?? null,
    foundWhileWorkingOn: task.foundWhileWorkingOn ?? null,
    dropReason: task.dropReason ? { ...task.dropReason } : null,
    engineOverride: task.engineOverride,
    initiativeEngineOverride: initiative?.engineOverride ?? null,
    peopleEngineSettings: task.peopleEngineSettings.map(({ roleKey, engineSettings }) => ({
      roleKey,
      engineSettings: { ...engineSettings },
    })),
  };
}

function toPullRequestEndResponse(end: PullRequestEnd): PullRequestEndResponse {
  return {
    outcome: end.outcome,
    number: end.number,
    url: end.url,
    at: end.at.toISOString(),
    method: end.method ?? null,
    by: toPullRequestEndedByResponse(end.by),
  };
}

export function toPullRequestEndedByResponse(by: PullRequestEndedBy): PullRequestEndedByResponse {
  return by.kind === "code-host" ? { kind: "code-host", name: by.name } : toAuthorResponse(by);
}

export function toAttachmentResponse(attachment: ListedAttachment): AttachmentResponse {
  const fields = {
    id: attachment.id,
    owner: toOwnerResponse(attachment.owner),
    name: attachment.name,
    addedBy: toAuthorResponse(attachment.addedBy),
    addedAt: attachment.addedAt.toISOString(),
  };
  if (attachment.kind === "link") return { kind: "link", ...fields, url: attachment.url };
  if (attachment.kind === "files-space-link") {
    return {
      kind: "files-space-link",
      ...fields,
      filesSpaceId: attachment.filesSpaceId,
      entryId: attachment.entryId,
      link: toFilesSpaceLinkStateResponse(attachment.link),
    };
  }
  return {
    kind: attachment.kind,
    ...fields,
    mediaType: attachment.mediaType,
    size: attachment.size,
    text: attachment.text,
    ...(attachment.copiedFrom !== undefined && { copiedFrom: attachment.copiedFrom }),
  };
}

export function toSearchResultsResponse(results: SearchResults): SearchResultsResponse {
  return {
    tasks: results.tasks.map(({ record, projectIds }) => ({
      id: record.id,
      title: record.title,
      state: record.state,
      archived: isArchived(record),
      projectIds: [...projectIds],
    })),
    ideas: results.ideas.map(({ record, projectIds }) => ({
      id: record.id,
      title: record.title,
      state: record.state,
      projectIds: [...projectIds],
    })),
    initiatives: results.initiatives.map(({ record, projectIds }) => ({
      id: record.id,
      name: record.name,
      state: record.state,
      projectIds: [...projectIds],
    })),
    attachments: results.documents.map(({ record, projectIds }) => ({
      id: record.id,
      name: record.name,
      owner: toOwnerResponse(record.owner),
      projectIds: [...projectIds],
    })),
    files: results.files.map((found) => ({ ...found })),
    inOtherProjects: {
      tasks: results.inOtherProjects.tasks,
      ideas: results.inOtherProjects.ideas,
      initiatives: results.inOtherProjects.initiatives,
      attachments: results.inOtherProjects.documents,
    },
  };
}

export function toOwnerResponse(owner: AttachmentOwner): AttachmentOwnerResponse {
  return { ...owner };
}

function toCreatorResponse(creator: Creator): CreatorResponse {
  if (creator.kind !== "tool") return toAuthorResponse(creator);
  const { tool, openedBy } = creator;
  return {
    kind: "tool",
    tool: toToolResponse(tool),
    openedBy: openedBy && { userId: openedBy.userId, name: openedBy.name },
  };
}

function toToolResponse({ toolId, name, version }: ToolRef): ToolRefResponse {
  return { toolId, name, version };
}

/** The tool that made a History entry, for its link; nothing for any other. */
function toolOf(by: StateChangeCause): { tool?: ToolRefResponse } {
  return by.kind === "tool" ? { tool: toToolResponse(by.tool) } : {};
}

function toAuthorResponse(author: Author): AuthorResponse {
  if (author.kind === "user") {
    return {
      kind: "user",
      user: author.user && { userId: author.user.userId, name: author.user.name },
      ...(author.proposedBy !== undefined && { proposedBy: author.proposedBy }),
    };
  }
  const { roleKey, askedBy, allowedBy } = author;
  return {
    kind: "person",
    roleKey,
    ...(askedBy && { askedBy: { userId: askedBy.userId, name: askedBy.name } }),
    ...(allowedBy && { allowedBy: { userId: allowedBy.userId, name: allowedBy.name } }),
  };
}

export function toSavedDropReasonResponse(reason: SavedDropReason): SavedDropReasonResponse {
  return {
    id: reason.id,
    words: reason.words,
    addedAt: reason.addedAt.toISOString(),
    lastUsedAt: reason.lastUsedAt?.toISOString() ?? null,
  };
}

export function toSavedViewResponse(savedView: SavedView): SavedViewResponse {
  return {
    id: savedView.id,
    name: savedView.name,
    filters: savedView.filters,
    savedAt: savedView.savedAt.toISOString(),
  };
}

/** What a move in the queue did, with each Task tied to those moved. */
export function toMovedInQueueResponse({
  changed,
  movedAlong,
  stayedWith,
}: MovedInQueue): MovedInQueueResponse {
  return {
    changed,
    movedAlong: movedAlong.map((task) => ({ ...task })),
    stayedWith: stayedWith.map((task) => ({ ...task })),
  };
}

/** The queue, given first place first, each Task with its place counted from 1. */
export function toQueueResponse(queue: readonly QueuedTask[]): QueuedTaskResponse[] {
  return queue.map(
    (
      { taskId, queuedAt, reasons, shortReasons, usageShortReasons, heldByOtherWork, behind },
      index,
    ) => ({
      taskId,
      place: index + 1,
      queuedAt: queuedAt.toISOString(),
      reasons: [...reasons],
      shortReasons: [...shortReasons],
      usageShortReasons: [...usageShortReasons],
      heldByOtherWork,
      behind: [...behind],
    }),
  );
}

/** The estimate in its ticked measures alone; a ticked one with no estimate is null. */
export function toUsageEstimateResponse({
  basis,
  engines,
  measures,
}: UsageEstimate): UsageEstimateResponse {
  return { basis: { ...basis }, engines: engines.map((each) => engineUsageOf(each, measures)) };
}

function engineUsageOf(
  { engineId, tokens, windows, cost }: EngineUsage,
  measures: readonly UsageMeasure[],
): EngineUsageEstimateResponse {
  const ticked = new Set(measures);
  return {
    engineId,
    ...(ticked.has("tokens") && { tokens }),
    ...(windows && ticked.has("fiveHourWindow") && { fiveHourWindow: windows.fiveHour ?? null }),
    ...(windows && ticked.has("sevenDayWindow") && { sevenDayWindow: windows.sevenDay ?? null }),
    ...(ticked.has("cost") && { cost: cost ?? null }),
  };
}

/** The measures and every engine id's caps; a cap that is off is null. */
export function toUsageSettingsResponse({ measures, caps }: UsageSettings): UsageSettingsResponse {
  return {
    measures: [...measures],
    caps: caps.map(({ engineId, windows, dailyTokens, dailyDollars }) => ({
      engineId,
      ...(windows && {
        windows: { fiveHour: windows.fiveHour ?? null, sevenDay: windows.sevenDay ?? null },
      }),
      dailyTokens: dailyTokens ?? null,
      dailyDollars: dailyDollars ?? null,
    })),
  };
}

export function toCheckYourselfListResponse(
  statements: readonly CheckYourselfStatement[],
): CheckYourselfListResponse {
  return {
    statements: statements.map(({ number, statement, reason, why, ticked, bugTask }) => ({
      number,
      statement,
      reason,
      why: why ?? null,
      ticked: ticked ? { by: ticked.by ?? null, at: ticked.at.toISOString() } : null,
      bugTask: bugTask ? { id: bugTask.id, title: bugTask.title } : null,
    })),
    checked: statements.filter(({ ticked }) => ticked).length,
  };
}

/** Each engine's use today, in the order read, and when the Daily caps reset. */
export function toUsageTodayResponse({ resetsAt, engines }: UsageToday): UsageTodayResponse {
  return {
    resetsAt: resetsAt.toISOString(),
    engines: engines.map(({ engineId, tokens, dollars }) => ({ engineId, tokens, dollars })),
  };
}

/** A record's History, oldest first, each entry's maker as the record words them after "by". */
export function toHistoryResponse(entries: readonly HistoryEntry[]): HistoryResponse {
  return entries.map(toHistoryEntryResponse);
}

function toHistoryEntryResponse(entry: HistoryEntry): HistoryResponse[number] {
  const at = entry.at.toISOString();
  if (entry.kind === "decision") {
    return {
      kind: "decision",
      at,
      decisionId: entry.decisionId,
      topicWords: entry.topicWords,
      putTo: entry.putTo ?? null,
      passedOn: entry.passedOn.map(({ name, at: passedOnAt, criticalWords }) => ({
        name,
        at: passedOnAt.toISOString(),
        criticalWords: criticalWords ?? null,
      })),
      answered: entry.answered
        ? { at: entry.answered.at.toISOString(), by: entry.answered.by }
        : null,
      question: entry.question ?? null,
      choice: entry.choice ?? null,
      closedAt: entry.closedAt?.toISOString() ?? null,
    };
  }
  if (entry.kind === "auto-mode-action") {
    const { into, remote, commit, subject, overrode } = entry.details;
    return {
      kind: "auto-mode-action",
      at,
      action: entry.action,
      into,
      remote,
      commit,
      subject: subject ?? null,
      overrodePullRequest: overrode === "pull-request",
    };
  }
  if (entry.kind === "git-state-operation") {
    return {
      kind: "git-state-operation",
      at,
      operation: entry.operation,
      outcome: entry.outcome,
      by: entry.by,
      askedBy: entry.askedBy,
      allowedBy: entry.allowedBy,
      why: entry.why,
      folder: entry.folder,
      branch: entry.branch,
      head: entry.head,
      paths: [...entry.paths],
      detail: entry.detail,
    };
  }
  if (entry.kind === "files-space-changes") {
    return {
      kind: "files-space-changes",
      at,
      by: stateChangeCauseWords(entry.by),
      stageRunId: entry.stageRunId ?? null,
      threadId: entry.threadId ?? null,
      changes: entry.changes.flatMap(({ change, filesSpaceId, entryId, path, toPath }) =>
        isFilesSpaceChange(change) ? [{ change, filesSpaceId, entryId, path, toPath }] : [],
      ),
    };
  }
  const by = stateChangeCauseWords(entry.by);
  switch (entry.kind) {
    case "captured":
      return { kind: "captured", at, by, ...toolOf(entry.by) };
    case "edit":
      return { kind: "edit", at, field: entry.field, by, ...toolOf(entry.by) };
    case "attachment-removal":
      return { kind: "attachment-removal", at, name: entry.name, by };
    case "auto-mode":
      return { kind: "auto-mode", at, autoMode: entry.autoMode, by };
    case "state-change":
      return {
        kind: "state-change",
        at,
        from: entry.from ?? null,
        to: entry.to,
        by,
        ...toolOf(entry.by),
      };
    case "wait":
      return {
        kind: "wait",
        at,
        change: entry.change,
        name: entry.name,
        ideaTitle: entry.ideaTitle ?? null,
        by,
      };
    case "roadmap":
      return {
        kind: "roadmap",
        at,
        change: entry.change,
        roadmapId: entry.roadmapId,
        roadmapName: entry.roadmapName,
        by,
      };
  }
}

export function toFireAlarmResponse(alarm: FireAlarm): FireAlarmResponse {
  return alarm.on ? { on: true, since: alarm.since.toISOString(), way: alarm.way } : { on: false };
}

/** A change Files records, as the contract knows them; a later one is left out. */
function isFilesSpaceChange(change: string): change is FilesSpaceChange {
  return (FILES_SPACE_CHANGES as readonly string[]).includes(change);
}
