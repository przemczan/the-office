import type { KeptFilesSpaceChanges } from "./files-space-work-changes.js";
import { initiativeBranchOf } from "./short-name.js";
import { branchDeletionWords } from "./branch-deletion.js";
import { attachmentLines } from "./attachment.js";
import type { ListedAttachment } from "./listed-attachments.js";
import {
  archivedByWords,
  authorWords,
  creatorWords,
  type ArchivedBy,
  type Author,
} from "./author.js";
import { checkYourselfLines, type CheckYourselfStatement } from "./check-yourself.js";
import type { TaskGitStateOperation } from "./git-state-operation-words.js";
import type { Idea } from "./idea.js";
import { initiativeProjectIds, pipelineIn, type Initiative } from "./initiative.js";
import {
  linkedIdeaWords,
  linkedInitiativeWords,
  linkedRecordLines,
  linkedTaskWords,
  type TaskLinks,
  whereOf,
} from "./linked-records.js";
import {
  historyLines,
  historyOf,
  taskHistoryLines,
  type AutoModeAction,
  type AutoModeChange,
  type AutoModeDecision,
  type RecordEdit,
} from "./record-edits.js";
import { autoModeWords, taskAutoMode } from "./auto-mode.js";
import type { Roadmap, RoadmapItemChange } from "./roadmap.js";
import type { StateChange } from "./state-change.js";
import { isPublishingTask, type Task } from "./task.js";
import { taskCiFailureLines, type TaskCiFailure } from "./task-ci-failure.js";
import { commitMessageOf } from "./task-commit-message.js";
import { descriptionWords } from "./task-description.js";
import { pullRequestEndWords } from "./task-pull-request.js";
import { TASK_KIND_NAMES } from "./task-kind-words.js";
import { TASK_STATE_NAMES } from "./task-states.js";
import { confirmationWords } from "./written-parts.js";
import {
  holds,
  NO_RECORD_WAITS,
  type RecordWaits,
  type WaitChange,
  type WaitRecord,
} from "./waits-for.js";
import {
  toolBehindTask,
  toolThatWrote,
  toolWrittenNote,
  toolWrittenWords,
  type TextEdits,
} from "./tool-written.js";
import { initiativeEngineLines, taskEngineLines, type EngineNames } from "./work-engine.js";

/** A Handover note with the Stage and the Role whose person wrote it. */
export interface HandoverNote {
  /** The Stage run whose note it is, which its Mentions are recorded by. */
  readonly stageRunId: string;
  readonly stageName: string;
  readonly roleKey: string;
  readonly note: string;
  /** When its run ended; undefined while it runs. */
  readonly endedAt: Date | undefined;
}

/** What every Stage of a Task did, in the order they ran. */
export interface AllStageResults {
  /** Each run's result as a line. */
  readonly lines: readonly string[];
  readonly handoverNotes: readonly HandoverNote[];
}

/**
 * A Decision on a Task waiting on the user, which Conversations keeps: by its id, which a person
 * answers it for the user by when they ask (spec §2.4), with its questions in order, each with its
 * options, none for a question answered in words, and whether every option that applies is picked.
 */
export interface DecisionWaitingOnTheUser {
  readonly id: string;
  readonly questions: readonly {
    readonly question: string;
    readonly options: readonly string[];
    /** Whether it is a choice of several: every option that applies is picked, one or more. */
    readonly ofSeveral: boolean;
  }[];
  /** Whether it asks approval of a call, which the user gives, or a person allowed to. */
  readonly approval: boolean;
}

/** What a Task's record is worded from, besides the Task. */
export interface TaskRecordParts {
  readonly attachments: readonly ListedAttachment[];
  readonly links: TaskLinks;
  readonly stageResults: AllStageResults;
  readonly stateChanges: readonly StateChange[];
  /** The edits of its fields, oldest first; none when left out. */
  readonly edits?: readonly RecordEdit[];
  /** Who changed what a tool wrote in it and its Idea; none when left out. */
  readonly textEdits?: TextEdits;
  /** The changes of its Auto mode switch, oldest first; none when left out. */
  readonly autoModeChanges?: readonly AutoModeChange[];
  /** The Decisions routed in Auto mode, the first asked first; none when left out. */
  readonly autoModeDecisions?: readonly AutoModeDecision[];
  /** What Auto mode did on the Task, such as its merges at Publish; none when left out. */
  readonly autoModeActions?: readonly AutoModeAction[];
  /** Its git-state operations on its worktree, the first started first; none when left out. */
  readonly gitStateOperations?: readonly TaskGitStateOperation[];
  /** Its Agents' changes in the Files spaces, oldest first; none when left out. */
  readonly filesSpaceChanges?: readonly KeptFilesSpaceChanges[];
  readonly decisionsWaiting: readonly DecisionWaitingOnTheUser[];
  /** Its Check yourself list, once Done; none when left out. */
  readonly checkYourself?: readonly CheckYourselfStatement[];
  /** The failed CI runs it was made for; undefined for any other Task. */
  readonly ciFailure?: TaskCiFailure | undefined;
  /** One line per Connected device that isn't Disconnected; none when it has none. */
  readonly connectedDeviceLines: readonly string[];
  /** The engines' names its engine override is named by; by its id when left out. */
  readonly engineNames?: EngineNames;
  /** The Task's Project, whose base branch and publishing mode name where Publish lands it. */
  readonly project?: {
    readonly baseBranch: string;
    readonly publishingMode: "push-and-pull-request" | "merge";
  };
}

function pipelineWords({ pipelineId }: Task): string {
  return pipelineId === undefined ? "no Pipeline yet" : `Pipeline ${pipelineId}`;
}

/**
 * A Task's record as an Agent reads it, through `read_task` or mentioned in a chat: its state,
 * Kind, priority, Tags and Pipeline, the version a Bug was found in, its Plan, Definition of Done, Check yourself list and Attachments, its Moves to another
 * Project, the failed CI runs it was made for, its Connected devices that aren't Disconnected, its linked records (one line each, never their own links), its Decisions waiting on the
 * user with their numbered options, its Stage results with every Handover note, and its History:
 * its kept state changes and edits, oldest first, with who or what made each.
 */
export function taskRecordText(
  task: Task,
  {
    attachments,
    links,
    stageResults,
    stateChanges,
    edits = [],
    textEdits,
    autoModeChanges = [],
    autoModeDecisions = [],
    autoModeActions = [],
    gitStateOperations = [],
    filesSpaceChanges = [],
    decisionsWaiting,
    checkYourself = [],
    ciFailure,
    connectedDeviceLines,
    engineNames = new Map(),
    project,
  }: TaskRecordParts,
): string {
  return [
    `${task.title} (Task ${task.id})`,
    `- Project ${task.projectId}; ${TASK_STATE_NAMES[task.state]}; ${TASK_KIND_NAMES[task.kind]}; ${task.priority} priority; ${pipelineWords(task)}`,
    ...(task.foundInVersion === undefined ? [] : [`- Found in version ${task.foundInVersion}`]),
    ...taskEngineLines(task, links.initiative?.engineOverride ?? null, engineNames),
    `- Auto mode: ${autoModeWords(taskAutoMode(task, links.initiative))}`,
    ...publishingTaskLines(task, links),
    ...publishesIntoLines(task, links, project),
    ...(task.tags.length > 0 ? [`- Tags: ${task.tags.join(", ")}`] : []),
    `- Created by ${creatorWords(task.createdBy)} on ${task.createdAt.toISOString()}`,
    ...archiveLines(task),
    ...(task.pullRequestEnd ? [`- ${pullRequestEndWords(task.pullRequestEnd)}`] : []),
    ...(task.branchDeletion ? [`- ${branchDeletionWords(task.branchDeletion)}`] : []),
    ...task.projectMoves.map(
      ({ from, to, at, by }) =>
        `- Moved from Project ${from} to Project ${to} by ${authorWords(by)} on ${at.toISOString()}`,
    ),
    ...(task.proposedPipeline
      ? [
          `- Proposed Pipeline ${task.proposedPipeline.pipelineId}, not yet confirmed:${task.proposedPipeline.reason}`,
        ]
      : []),
    "",
    "Description:",
    descriptionWords(task.description, toolBehindTask(task, links.idea, textEdits), textEdits),
    "",
    task.plan === "" ? "Plan:" : `Plan, ${confirmationWords(task.planConfirmed)}:`,
    task.plan === "" ? "No Plan yet." : task.plan,
    ...(task.filesToChange.length === 0
      ? []
      : ["", "Files to change:", ...task.filesToChange.map((path) => `- ${path}`)]),
    "",
    task.definitionOfDone.length === 0
      ? "Definition of Done:"
      : `Definition of Done, ${confirmationWords(task.definitionOfDoneConfirmed)}:`,
    ...(task.definitionOfDone.length === 0
      ? ["Not written yet."]
      : task.definitionOfDone.map((statement) => `- ${statement}`)),
    "",
    ...(checkYourself.length === 0 ? [] : [...checkYourselfLines(checkYourself), ""]),
    ...commitMessageLines(task),
    "",
    "Linked records:",
    ...orNone(linkedRecordLines(links)),
    "",
    "Attachments:",
    ...attachmentLines(attachments),
    "",
    ...(ciFailure === undefined ? [] : [...taskCiFailureLines(ciFailure), ""]),
    ...(connectedDeviceLines.length === 0
      ? []
      : ["Connected devices:", ...connectedDeviceLines.map((line) => `- ${line}`), ""]),
    "Decisions waiting on the user:",
    ...orNone(decisionsWaiting.flatMap(waitingDecisionLines)),
    "",
    "Stage results:",
    ...orNone(stageResults.lines),
    ...handoverNoteLines(stageResults.handoverNotes),
    "",
    ...taskHistoryLines(
      stateChanges,
      edits,
      autoModeChanges,
      autoModeDecisions,
      autoModeActions,
      gitStateOperations,
      filesSpaceChanges,
    ),
  ].join("\n");
}

/** The commit message Publish lands the Task as, saying when it is the default or published. */
function commitMessageLines(task: Task): string[] {
  const published = task.commitMessagePublishedAt
    ? `, published on ${task.commitMessagePublishedAt.toISOString()}`
    : "";
  const heading =
    task.commitMessage === ""
      ? `Commit message, none written, so Publish uses the default${published}:`
      : `Commit message${published}:`;
  return [heading, commitMessageOf(task)];
}

/**
 * Its last Restore, and its Archive while it is in it: by whom when that was kept (an Archive from
 * before it was names nobody).
 */
function archiveLines({
  archivedAt,
  archivedBy,
  restoredAt,
  restoredBy,
}: {
  readonly archivedAt?: Date | undefined;
  readonly archivedBy?: ArchivedBy | undefined;
  readonly restoredAt?: Date | undefined;
  readonly restoredBy?: Author | undefined;
}): string[] {
  const restored = restoredBy ? ` by ${authorWords(restoredBy)}` : "";
  const archived = archivedBy ? ` by ${archivedByWords(archivedBy)}` : "";
  return [
    ...(restoredAt
      ? [`- Restored from the Archive${restored} on ${restoredAt.toISOString()}`]
      : []),
    ...(archivedAt
      ? [`- Archived${archived} on ${archivedAt.toISOString()}: off the board, its state as it was`]
      : []),
  ];
}

/** What a Publishing Task does, on its record: it publishes its Initiative's whole change. */
function publishingTaskLines(task: Task, { initiative }: TaskLinks): string[] {
  if (!isPublishingTask(task) || initiative?.shortName === undefined) return [];
  return [
    `- Publishing Task: it publishes the Initiative's whole change in this Project from ${initiativeBranchOf(initiative.shortName)}, which its worktree holds itself, into the base branch`,
  ];
}

/** How Publish lands a Task: by the Project's mode, or by merge when the Task is in Auto mode. */
function publishedByWords(
  publishingMode: "push-and-pull-request" | "merge",
  inAutoMode: boolean,
): string {
  if (inAutoMode) return publishingMode === "merge" ? "merge" : "merge (Auto mode)";
  return publishingMode === "push-and-pull-request" ? "pull request" : "merge";
}

/**
 * Where the Task starts and its Publish lands it, as it stands in its Brief: its Target branch,
 * else its Initiative's branch (by merge), else the Project's base branch by its publishing mode.
 * A Publishing Task's own line says what it publishes.
 */
function publishesIntoLines(
  task: Task,
  { initiative }: TaskLinks,
  project: TaskRecordParts["project"],
): string[] {
  if (!project || isPublishingTask(task)) return [];
  const byMode = publishedByWords(project.publishingMode, taskAutoMode(task, initiative).on);
  if (task.targetBranch !== undefined) {
    return [`- Target branch: publishes into ${task.targetBranch}, by ${byMode}`];
  }
  if (initiative?.shortName !== undefined && pipelineIn(initiative, task.projectId) !== undefined) {
    return [
      `- Publishes into the Initiative's branch ${initiativeBranchOf(initiative.shortName)}, by merge`,
    ];
  }
  return [`- Publishes into the base branch ${project.baseBranch}, by ${byMode}`];
}

/**
 * A Decision waiting on the user: its id, then each question numbered from 1 with its options
 * numbered from 1, as answer_decision takes them.
 */
function waitingDecisionLines({ id, questions, approval }: DecisionWaitingOnTheUser) {
  return [
    `- Decision ${id}${approval ? ": an approval of a call, which the user gives on its card, or a person allowed to approve held calls" : ""}`,
    ...questions.flatMap(({ question, options, ofSeveral }, index) => [
      `  Question ${index + 1}: ${question}${ofSeveral ? " (a choice of several: every option that applies, by their numbers)" : ""}`,
      ...options.map((option, number) => `    ${number + 1}. ${option}`),
    ]),
  ];
}

function orNone(lines: readonly string[]): readonly string[] {
  return lines.length === 0 ? ["None."] : lines;
}

function handoverNoteLines(notes: readonly HandoverNote[]): string[] {
  if (notes.length === 0) return [];
  return [
    "",
    "Handover notes:",
    ...notes.map(
      ({ stageName, roleKey, note }) => `- ${stageName}, by the Role ${roleKey}: ${note}`,
    ),
  ];
}

/** What an Initiative's record and a planning Brief's Initiative section are worded from. */
export interface InitiativeRecord {
  readonly initiative: Initiative;
  /** The Idea it was shaped from; undefined for one created from none (create_initiative). */
  readonly idea?: Idea;
  /** The edits of that Idea, which say whether a tool's words are in it; none when left out. */
  readonly ideaEdits?: readonly RecordEdit[];
  /** Its Tasks, in the order they were added. */
  readonly tasks: readonly Task[];
  /** Every Task by its id, where the Tasks its Tasks wait for are looked up. */
  readonly blockers: ReadonlyMap<string, Task>;
  readonly attachments: readonly ListedAttachment[];
  /** The names of the Pipelines it has in its Projects, by id, those the library still has. */
  readonly pipelineNames: ReadonlyMap<string, string>;
  /** The engines' names its engine override is named by; by its id when left out. */
  readonly engineNames?: EngineNames;
  /** The edits of its outcome, oldest first; none when left out. */
  readonly edits?: readonly RecordEdit[];
  /** The changes of its Auto mode switch, oldest first; none when left out. */
  readonly autoModeChanges?: readonly AutoModeChange[];
  /** Its Agents' changes in the Files spaces, oldest first; none when left out. */
  readonly filesSpaceChanges?: readonly KeptFilesSpaceChanges[];
  /** What it waits for and what waits for it; none when left out. */
  readonly waits?: RecordWaits;
  /** The changes of its waits, oldest first; none when left out. */
  readonly waitChanges?: readonly WaitChange[];
  /** The Roadmap it is in; none when left out. */
  readonly roadmap?: Roadmap | undefined;
  /** Its moves into and out of Roadmaps, oldest first; none when left out. */
  readonly roadmapChanges?: readonly RoadmapItemChange[];
}

/**
 * An Initiative's record as an Agent reads it, in its Thread or mentioned in a chat: its state and
 * outcome, the Idea it was shaped from if any, its Attachments, its Tasks in the order they were
 * added, each with its Project, state and the Tasks it waits for, its Publishing Tasks apart, the
 * Ideas and Initiatives it waits for and that wait for it, and its History, the edits of its
 * outcome with who made each.
 */
export function initiativeRecordText({
  initiative,
  idea,
  ideaEdits = [],
  tasks,
  blockers,
  attachments,
  pipelineNames,
  engineNames = new Map(),
  edits = [],
  autoModeChanges = [],
  filesSpaceChanges = [],
  waits = NO_RECORD_WAITS,
  waitChanges = [],
  roadmap,
  roadmapChanges = [],
}: InitiativeRecord): string {
  const ordinary = tasks.filter((task) => !isPublishingTask(task));
  const publishing = tasks.filter(isPublishingTask);
  return [
    `${initiative.name} (Initiative ${initiative.id})`,
    `- ${initiative.state}; spans ${projectsWords(initiativeProjectIds(tasks))}`,
    ...(idea ? shapedFromLines(idea, ideaEdits) : []),
    ...roadmapLines(roadmap),
    ...recordWaitLines(waits),
    `- Created by ${authorWords(initiative.createdBy)} on ${initiative.createdAt.toISOString()}`,
    ...(initiative.endedAt
      ? [
          `- ${initiative.state === "done" ? "Done" : "Dropped"} on ${initiative.endedAt.toISOString()}`,
        ]
      : []),
    ...archiveLines(initiative),
    `- Auto mode: ${initiative.autoMode ? "on" : "off"}`,
    ...initiativeEngineLines(initiative, engineNames),
    ...initiativePipelineLines(initiative, initiativeProjectIds(tasks), pipelineNames),
    "",
    "Outcome:",
    outcomeWords(initiative, edits),
    "",
    "Tasks:",
    ...(ordinary.length === 0
      ? ["None yet."]
      : ordinary.map((task) => `- ${initiativeTaskLine(task, blockers)}`)),
    ...(publishing.length === 0
      ? []
      : [
          "",
          "Publishing Tasks, each publishing the whole change in its Project:",
          ...publishing.map((task) => `- ${initiativeTaskLine(task, blockers)}`),
        ]),
    "",
    "Attachments:",
    ...attachmentLines(attachments),
    "",
    ...historyLines(
      historyOf(
        [],
        edits,
        [],
        autoModeChanges,
        [],
        [],
        [],
        filesSpaceChanges,
        waitChanges,
        roadmapChanges,
      ),
    ),
  ].join("\n");
}

/**
 * The Initiative's Pipeline in each Project it spans (`projectIds`), its Short name and its branch
 * in each Project (spec 2.1, 5.5); a Project with None publishes Task by Task.
 */
export function initiativePipelineLines(
  initiative: Initiative,
  projectIds: readonly string[],
  pipelineNames: ReadonlyMap<string, string>,
): string[] {
  const { shortName } = initiative;
  const pipelineLines = projectIds.map((projectId) => {
    const pipelineId = pipelineIn(initiative, projectId);
    const name = pipelineId === undefined ? undefined : pipelineNames.get(pipelineId);
    const pipeline =
      pipelineId === undefined
        ? "None, so each of its Tasks publishes on its own"
        : name === undefined
          ? pipelineId
          : `${name} (${pipelineId})`;
    return `- Initiative's Pipeline in the Project ${projectId}: ${pipeline}`;
  });
  const branchLines =
    shortName === undefined
      ? []
      : initiative.branches.flatMap(({ projectId, madeAt, deletion }) => [
          `- Initiative's branch ${initiativeBranchOf(shortName)} in the Project ${projectId}, made on ${madeAt.toISOString()}`,
          ...(deletion ? [`  ${branchDeletionWords(deletion)}`] : []),
        ]);
  return [
    ...pipelineLines,
    ...(shortName === undefined ? [] : [`- Short name: ${shortName}`]),
    ...branchLines,
  ];
}

function projectsWords(projectIds: readonly string[]): string {
  if (projectIds.length === 0) return "no Project yet";
  return projectIds.map((projectId) => `the Project ${projectId}`).join(", ");
}

/** Its outcome as an Agent reads it, one written after a tool's question marked as data. */
export function outcomeWords(
  { outcome, createdBy }: Initiative,
  edits: readonly RecordEdit[] = [],
): string {
  if (outcome === "") return "Not written yet.";
  const tool = toolThatWrote(createdBy, edits);
  return tool ? toolWrittenWords(tool, "outcome", outcome, edits) : outcome;
}

/** A Task of an Initiative: its Project, state and the Tasks it waits for, looked up in `blockers`. */
export function initiativeTaskLine(task: Task, blockers: ReadonlyMap<string, Task>): string {
  const line = `${task.title} (Task ${task.id}), in the Project ${task.projectId}, ${TASK_STATE_NAMES[task.state]}`;
  if (task.blockedBy.length === 0) return line;
  const waitsFor = task.blockedBy.map((blockerId) => {
    const blocker = blockers.get(blockerId);
    return blocker
      ? `${blocker.title} (Task ${blocker.id}, ${TASK_STATE_NAMES[blocker.state]})`
      : `the Task ${blockerId}`;
  });
  return `${line}; must wait for ${waitsFor.join(", ")}`;
}

/** The Task or Initiative an Idea was shaped into, if it was. */
export type ShapedInto =
  | { readonly kind: "task"; readonly task: Task }
  | { readonly kind: "initiative"; readonly initiative: Initiative };

/**
 * An Idea's record as an Agent reads it, through `read_idea` or mentioned in a chat: its notes,
 * who captured it and when, its Attachments, the Task or Initiative it was shaped into, the Task
 * it was found while working on, the Ideas and Initiatives it waits for and that wait for it, and
 * its History, the edits of its title, notes and Project and the changes of its waits, with who
 * made each.
 */
export function ideaRecordText(
  idea: Idea,
  shapedInto: ShapedInto | undefined,
  attachments: readonly ListedAttachment[],
  edits: readonly RecordEdit[] = [],
  foundWhileWorkingOn: Task | undefined = undefined,
  waits: RecordWaits = NO_RECORD_WAITS,
  waitChanges: readonly WaitChange[] = [],
  roadmap: Roadmap | undefined = undefined,
  roadmapChanges: readonly RoadmapItemChange[] = [],
): string {
  return [
    `${idea.title} (Idea ${idea.id})`,
    `- ${whereOf(idea.projectId)}; ${idea.state}`,
    ...(shapedInto ? [`- Shaped into: ${shapedIntoWords(shapedInto)}`] : []),
    ...(foundWhileWorkingOn
      ? [`- Found while working on: ${linkedTaskWords(foundWhileWorkingOn)}`]
      : []),
    ...roadmapLines(roadmap),
    ...recordWaitLines(waits),
    `- Captured by ${creatorWords(idea.capturedBy)} on ${idea.capturedAt.toISOString()}`,
    "",
    "Notes:",
    ideaNotesWords(idea, edits),
    "",
    "Attachments:",
    ...attachmentLines(attachments),
    "",
    ...historyLines(historyOf([], edits, [], [], [], [], [], [], waitChanges, roadmapChanges)),
  ].join("\n");
}

/** The Idea an Initiative was shaped from, by its title, a tool's marked as data. */
function shapedFromLines(idea: Idea, edits: readonly RecordEdit[]): string[] {
  const tool = toolThatWrote(idea.capturedBy, edits);
  return [
    `- Shaped from: ${linkedIdeaWords(idea)}`,
    ...(tool ? [`  ${toolWrittenNote(tool, "Idea's title", edits)}`] : []),
  ];
}

/** Its notes, "None." for none, a tool's marked as data. */
function ideaNotesWords({ notes, capturedBy }: Idea, edits: readonly RecordEdit[]): string {
  const words = notes === "" ? "None." : notes;
  const tool = toolThatWrote(capturedBy, edits);
  return tool ? toolWrittenWords(tool, "Idea's title and notes", words, edits) : words;
}

function shapedIntoWords(shapedInto: ShapedInto): string {
  return shapedInto.kind === "task"
    ? linkedTaskWords(shapedInto.task)
    : linkedInitiativeWords(shapedInto.initiative);
}

/**
 * What an Idea or an Initiative waits for and what waits for it, one line each with its kind, name,
 * id and state (spec 2.1.4, "Waits for"); a Done or Dropped one waited for is kept and marked.
 */
export function recordWaitLines({ waitsFor, waitingForIt }: RecordWaits): string[] {
  return [
    ...waitsFor.map((record) => `- Waits for: ${waitRecordWords(record, waitedForNote(record))}`),
    ...waitingForIt.map((record) => `- Waiting for it: ${waitRecordWords(record)}`),
  ];
}

/** A record of a wait in a few words, marked when archived; `note` follows its state. */
function waitRecordWords(record: WaitRecord, note = ""): string {
  const archived = record.archived ? ", archived" : "";
  return record.kind === "idea"
    ? `the Idea ${record.name} (Idea ${record.id}), ${record.state}${note}${archived}; read_idea reads it`
    : `the Initiative ${record.name} (Initiative ${record.id}), ${record.state}${note}${archived}; read_initiative reads it`;
}

/** Whether a record waited for still holds the waiting one back (`holds`). */
function waitedForNote(record: WaitRecord): string {
  if (holds(record)) return record.kind === "idea" ? ", not yet shaped, so it holds" : "";
  return ", so it no longer holds it back";
}

/** The Roadmap the Idea or Initiative is in, by its name and id (spec 2.1.7, "Items"). */
function roadmapLines(roadmap: Roadmap | undefined): string[] {
  if (!roadmap) return [];
  const archived = roadmap.archivedAt ? ", archived" : "";
  return [`- Roadmap: ${roadmap.name} (${roadmap.id})${archived}; read_roadmap reads it`];
}
