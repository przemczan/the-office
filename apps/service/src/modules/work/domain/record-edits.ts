import type { DomainEvent } from "../../../platform/events/domain-event.js";
import type { Author, Creator } from "./author.js";
import {
  filesSpaceChangeLines,
  filesSpaceChangesWords,
  type KeptFilesSpaceChanges,
} from "./files-space-work-changes.js";
import { gitStateOperationWords, type TaskGitStateOperation } from "./git-state-operation-words.js";
import type { Idea } from "./idea.js";
import type { Initiative } from "./initiative.js";
import { stateChangeCauseWords, type StateChange, type StateChangeCause } from "./state-change.js";
import type { Task } from "./task.js";
import { TASK_STATE_NAMES } from "./task-states.js";
import type { RoadmapItemChange } from "./roadmap.js";
import type { WaitChange } from "./waits-for.js";

/**
 * A field of a Task, an Idea or an Initiative whose edits its History keeps; `dropped` is an Idea's
 * drop, as an Idea keeps no moves between states.
 */
export type EditedField =
  | "title"
  | "description"
  | "kind"
  | "priority"
  | "plan"
  | "definition-of-done"
  | "notes"
  | "project"
  | "outcome"
  | "tags"
  | "dropped";

/** The kind of record an edit was made on. */
export type EditedRecordKind = "task" | "idea" | "initiative";

/** A Task, an Idea or an Initiative, by its id, whose edits are kept. */
export interface EditedRecord {
  readonly kind: EditedRecordKind;
  readonly id: string;
}

/**
 * One edit of one field of a record, kept with who made it and when, never the old or new value:
 * saved with the change that made it, only when the field's value changed.
 */
export interface RecordEdit {
  readonly field: EditedField;
  readonly at: Date;
  readonly by: StateChangeCause;
}

/** A change of a record, with the edits it makes, kept with it as it is saved. */
interface EditingChange {
  readonly event: DomainEvent;
  readonly edits?: readonly RecordEdit[];
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((each, index) => each === b[index]);
}

/** The fields of a Task whose edits are kept that differ between `before` and `after`. */
export function taskEditedFields(before: Task, after: Task): EditedField[] {
  return [
    ...(before.title === after.title ? [] : (["title"] as const)),
    ...(before.description === after.description ? [] : (["description"] as const)),
    ...(before.kind === after.kind ? [] : (["kind"] as const)),
    ...(before.priority === after.priority ? [] : (["priority"] as const)),
    ...(before.plan === after.plan && sameList(before.filesToChange, after.filesToChange)
      ? []
      : (["plan"] as const)),
    ...(sameList(before.definitionOfDone, after.definitionOfDone)
      ? []
      : (["definition-of-done"] as const)),
    ...(sameList(before.tags, after.tags) ? [] : (["tags"] as const)),
  ];
}

/** The fields of an Idea whose edits are kept that differ between `before` and `after`. */
export function ideaEditedFields(before: Idea, after: Idea): EditedField[] {
  return [
    ...(before.title === after.title ? [] : (["title"] as const)),
    ...(before.notes === after.notes ? [] : (["notes"] as const)),
    ...(before.projectId === after.projectId ? [] : (["project"] as const)),
    ...(before.state !== "dropped" && after.state === "dropped" ? (["dropped"] as const) : []),
  ];
}

/** The fields of an Initiative whose edits are kept that differ between `before` and `after`. */
export function initiativeEditedFields(before: Initiative, after: Initiative): EditedField[] {
  return before.outcome === after.outcome ? [] : ["outcome"];
}

/**
 * The change with an edit kept for each of `fields`, made `by` at the change's time; the change as
 * it is for none, and undefined for no change.
 */
export function withEdits<Change extends EditingChange>(
  change: Change | undefined,
  fields: readonly EditedField[],
  by: Creator,
): Change | undefined {
  if (!change || fields.length === 0) return change;
  const at = change.event.occurredAt;
  return {
    ...change,
    edits: [...(change.edits ?? []), ...fields.map((field) => ({ field, at, by }))],
  };
}

/** The change of a Task, with an edit kept for each field it changed, by `by`. */
export function withTaskEdits<Change extends EditingChange & { readonly task: Task }>(
  change: Change | undefined,
  before: Task,
  by: Creator,
): Change | undefined {
  return change && withEdits(change, taskEditedFields(before, change.task), by);
}

/** The change of an Idea, with an edit kept for each field it changed, by `by`. */
export function withIdeaEdits<Change extends EditingChange & { readonly idea: Idea }>(
  change: Change | undefined,
  before: Idea,
  by: Creator,
): Change | undefined {
  return change && withEdits(change, ideaEditedFields(before, change.idea), by);
}

/** The change of an Initiative, with an edit kept for each field it changed, by `by`. */
export function withInitiativeEdits<
  Change extends EditingChange & { readonly initiative: Initiative },
>(change: Change | undefined, before: Initiative, by: Author): Change | undefined {
  return change && withEdits(change, initiativeEditedFields(before, change.initiative), by);
}

/**
 * The removal of one Attachment from a record, kept with its name as it was, who removed it and
 * when. The Attachment itself is gone.
 */
export interface AttachmentRemoval {
  readonly record: EditedRecord;
  readonly name: string;
  readonly at: Date;
  readonly by: StateChangeCause;
}

/**
 * A change of a Task's or an Initiative's Auto mode switch, kept with its new value, who made it
 * and when; null for a Task that follows its Initiative now. Saved with the change that made it.
 */
export interface AutoModeChange {
  readonly record: EditedRecord;
  readonly autoMode: boolean | null;
  readonly at: Date;
  readonly by: StateChangeCause;
}

/**
 * A Decision of a Task routed in Auto mode (spec §2.1.5), as its History keeps it: when it was put
 * to someone in the user's place and to whom, each pass-on and the answer, each with who.
 */
export interface AutoModeDecision {
  readonly decisionId: string;
  /** When it was opened and put to `putTo`. */
  readonly at: Date;
  readonly topicWords: string;
  /** Who it was put to, by name; undefined when nobody could answer and it waited on the user. */
  readonly putTo: string | undefined;
  readonly passedOn: readonly {
    readonly name: string;
    readonly at: Date;
    /** The critical category's words when they passed it on to the user; undefined to another person. */
    readonly criticalWords: string | undefined;
  }[];
  /** Undefined while it waits. */
  readonly answered: { readonly at: Date; readonly by: string } | undefined;
  /** What it asked. */
  readonly question?: string | undefined;
  /** The answer in words: the option chosen, with its comment. */
  readonly choice?: string | undefined;
  /** When it was closed unanswered, as someone acted at the Gate it asks about. */
  readonly closedAt?: Date | undefined;
}

/**
 * What Auto mode did on a Task's own (spec §2.3.4, "Publish in Auto mode"), kept in its History as
 * made by Auto mode: a merge at Publish, with where it landed and the commit.
 */
export interface AutoModeAction {
  readonly action: "merged";
  readonly at: Date;
  readonly details: AutoModeActionDetails;
}

/** What Publish tells of a merge it made in Auto mode, which becomes an `AutoModeAction`. */
export interface AutoModeMerge {
  readonly into: { readonly remote: string; readonly branch: string };
  readonly commit: string;
  readonly subject?: string | undefined;
  /** Whether the Project publishes by pull request, which the merge took the place of. */
  readonly overrodePullRequest: boolean;
}

/** What an Auto mode action did, as it is kept. */
export interface AutoModeActionDetails {
  /** The branch it merged into, on its remote. */
  readonly into: string;
  readonly remote: string;
  readonly commit: string;
  readonly subject?: string;
  /** What the merge took the place of: the pull request the Project publishes by; null for none. */
  readonly overrode: "pull-request" | null;
}

/**
 * A line of a record's History: an Idea's capture, a Task's move between states, an edit of one field, the removal
 * of an Attachment, a change of its Auto mode, an action of Auto mode, a Decision routed in Auto
 * mode, a Task's git-state operation on its worktree, or a change of an Idea's or an Initiative's
 * waits or of its place in a Roadmap.
 */
export type HistoryEntry =
  | { readonly kind: "captured"; readonly at: Date; readonly by: Creator }
  | ({ readonly kind: "auto-mode-action" } & AutoModeAction)
  | ({ readonly kind: "state-change" } & StateChange)
  | ({ readonly kind: "edit" } & RecordEdit)
  | ({ readonly kind: "attachment-removal" } & Omit<AttachmentRemoval, "record">)
  | ({ readonly kind: "auto-mode" } & Omit<AutoModeChange, "record">)
  | ({ readonly kind: "decision" } & AutoModeDecision)
  | ({ readonly kind: "git-state-operation" } & TaskGitStateOperation)
  | ({ readonly kind: "files-space-changes" } & FilesSpaceChangesEntry)
  | ({ readonly kind: "wait" } & Omit<WaitChange, "record">)
  | ({ readonly kind: "roadmap" } & Omit<RoadmapItemChange, "record">);

/** The changes an Agent made in the Files spaces in one Stage run, or one turn of a Thread. */
export interface FilesSpaceChangesEntry extends Pick<
  KeptFilesSpaceChanges,
  "stageRunId" | "threadId" | "changes" | "at"
> {
  readonly by: Author;
}

/**
 * An entry kept with its own words of who made it, rather than a cause: Auto mode's, a Decision's
 * or a git-state operation's.
 */
type OwnCauseEntry = Extract<
  HistoryEntry,
  { kind: "decision" | "auto-mode-action" | "git-state-operation" }
>;

function hasOwnCause(entry: HistoryEntry): entry is OwnCauseEntry {
  return (
    entry.kind === "decision" ||
    entry.kind === "auto-mode-action" ||
    entry.kind === "git-state-operation"
  );
}

/** Who or what made an entry. */
function entryCauseWords(entry: Exclude<HistoryEntry, OwnCauseEntry>): string {
  return stateChangeCauseWords(entry.by);
}

/**
 * A record's History, oldest first: its state changes, its edits, its Attachment removals and its
 * Auto mode changes and its Decisions routed in Auto mode, each in the order it was saved, merged
 * by their time, a state change first of any made at once, as the creation comes before anything
 * done to the record, then an edit, then a removal, then an Auto mode change, then a Decision, then
 * an Auto mode action, then a git-state operation (a Task's alone, by when it started), then the
 * Files spaces' changes, then a move into or out of a Roadmap, then a change of its waits (an
 * Idea's or an Initiative's), as a capture into a Roadmap names its Roadmap before its waits.
 */
export function historyOf(
  stateChanges: readonly StateChange[],
  edits: readonly RecordEdit[],
  removals: readonly AttachmentRemoval[] = [],
  autoModeChanges: readonly AutoModeChange[] = [],
  decisions: readonly AutoModeDecision[] = [],
  actions: readonly AutoModeAction[] = [],
  gitStateOperations: readonly TaskGitStateOperation[] = [],
  filesSpaceChanges: readonly KeptFilesSpaceChanges[] = [],
  waitChanges: readonly WaitChange[] = [],
  roadmapChanges: readonly RoadmapItemChange[] = [],
): HistoryEntry[] {
  const lists: HistoryEntry[][] = [
    stateChanges.map((change) => ({ kind: "state-change", ...change })),
    edits.map((edit) => ({ kind: "edit", ...edit })),
    removals.map(({ name, at, by }) => ({ kind: "attachment-removal", name, at, by })),
    autoModeChanges.map(({ autoMode, at, by }) => ({ kind: "auto-mode", autoMode, at, by })),
    decisions.map((decision) => ({ kind: "decision", ...decision })),
    actions.map((action) => ({ kind: "auto-mode-action", ...action })),
    gitStateOperations.map((operation) => ({ kind: "git-state-operation", ...operation })),
    filesSpaceChanges.map(({ stageRunId, threadId, changes, madeBy, at }) => ({
      kind: "files-space-changes",
      stageRunId,
      threadId,
      changes,
      by: madeBy,
      at,
    })),
    roadmapChanges.map(({ change, roadmapId, roadmapName, at, by }) => ({
      kind: "roadmap",
      change,
      roadmapId,
      roadmapName,
      at,
      by,
    })),
    waitChanges.map(({ change, name, ideaTitle, at, by }) => ({
      kind: "wait",
      change,
      name,
      ideaTitle,
      at,
      by,
    })),
  ];
  const merged: HistoryEntry[] = [];
  for (;;) {
    // The list whose first entry is the earliest; the first list of any made at once.
    const next = lists.reduce<HistoryEntry[] | undefined>((earliest, list) => {
      const head = list[0];
      if (!head) return earliest;
      return !earliest?.[0] || head.at.getTime() < earliest[0].at.getTime() ? list : earliest;
    }, undefined);
    const entry = next?.shift();
    if (!entry) return merged;
    merged.push(entry);
  }
}

const FIELD_NAMES: Readonly<Record<Exclude<EditedField, "dropped">, string>> = {
  title: "Title",
  description: "Description",
  kind: "Kind",
  priority: "Priority",
  plan: "Plan",
  "definition-of-done": "Definition of Done",
  notes: "Notes",
  project: "Project",
  outcome: "Outcome",
  tags: "Tags",
};

/** What a History line says happened: a capture, a move, the creation, or an edit of a field. */
export function historyEntryWords(entry: HistoryEntry): string {
  if (entry.kind === "captured") return "captured";
  if (entry.kind === "edit") {
    return entry.field === "dropped" ? "Dropped" : `${FIELD_NAMES[entry.field]} edited`;
  }
  if (entry.kind === "attachment-removal") return `Attachment “${entry.name}” removed`;
  if (entry.kind === "decision") return decisionWords(entry);
  if (entry.kind === "auto-mode-action") return autoModeActionWords(entry);
  if (entry.kind === "git-state-operation") return gitStateOperationWords(entry);
  if (entry.kind === "files-space-changes") return filesSpaceChangesWords(entry.changes);
  if (entry.kind === "wait") return waitChangeWords(entry);
  if (entry.kind === "roadmap") return roadmapChangeWords(entry);
  if (entry.kind === "auto-mode") {
    if (entry.autoMode === null) return "Auto mode follows the Initiative";
    return `Auto mode turned ${entry.autoMode ? "on" : "off"}`;
  }
  return entry.from === undefined
    ? `created in ${TASK_STATE_NAMES[entry.to]}`
    : `${TASK_STATE_NAMES[entry.from]} → ${TASK_STATE_NAMES[entry.to]}`;
}

/** A change of a record's waits in the spec's words (2.1.4, "Waits for", "Waits carried over on shaping"). */
export function waitChangeWords({
  change,
  name,
  ideaTitle,
}: Pick<WaitChange, "change" | "name" | "ideaTitle">): string {
  switch (change) {
    case "added":
      return `Now waits for ${name}`;
    case "removed":
      return `No longer waits for ${name}`;
    case "carried-over":
      return `Waits carried over from the Idea ${ideaTitle ?? name}`;
    case "replaced":
      return `Now waits for ${name}, in place of the Idea ${ideaTitle ?? ""}`.trimEnd();
    case "removed-on-shaping":
      return `No longer waits for ${name}: it was shaped into a Task`;
  }
}

/** A move into or out of a Roadmap in the spec's words (2.1.7, "Items"); "by …" follows it. */
export function roadmapChangeWords({
  change,
  roadmapName,
}: Pick<RoadmapItemChange, "change" | "roadmapName">): string {
  switch (change) {
    case "added":
      return `Added to the Roadmap ${roadmapName}`;
    case "taken-out":
      return `Taken out of the Roadmap ${roadmapName}`;
    case "took-idea-place":
      return `Took the Idea's place in the Roadmap ${roadmapName}`;
    case "left-on-shaping":
      return `Left the Roadmap ${roadmapName} as it was shaped`;
  }
}

const SHORT_COMMIT_LENGTH = 8;

/** An Auto mode merge in one line, made by Auto mode, with what it took the place of. */
function autoModeActionWords({ details }: AutoModeAction): string {
  const short = details.commit.slice(0, SHORT_COMMIT_LENGTH);
  const landed =
    details.subject === undefined
      ? `Merged into ${details.into} on ${details.remote}, which is now at ${short}`
      : `Merged into ${details.into} on ${details.remote} as one commit ${short}`;
  const instead =
    details.overrode === "pull-request" ? " (the Project publishes by pull request)" : "";
  return `${landed}, by Auto mode${instead}`;
}

/**
 * A Decision routed in Auto mode in one line: to whom it was put, each pass-on with its category,
 * and who answered it and when.
 */
function decisionWords(entry: AutoModeDecision): string {
  const parts = [
    entry.putTo === undefined
      ? `Decision about ${entry.topicWords} waited on the user in Auto mode`
      : `Decision about ${entry.topicWords} put to ${entry.putTo} in Auto mode`,
    ...entry.passedOn.map(
      ({ name, at, criticalWords }) =>
        `passed on by ${name} at ${at.toISOString()}${criticalWords === undefined ? "" : ` to the user as critical, ${criticalWords}`}`,
    ),
    ...(entry.answered
      ? [`answered by ${entry.answered.by} at ${entry.answered.at.toISOString()}`]
      : []),
    ...(entry.closedAt ? [`closed unanswered at ${entry.closedAt.toISOString()}`] : []),
  ];
  const asked = entry.question === undefined ? "" : ` (${entry.question})`;
  const chose = entry.answered && entry.choice !== undefined ? `: chose ${entry.choice}` : "";
  return `${parts.join(", ")}${asked}${chose}`;
}

/**
 * A record's History as an Agent reads it, oldest first, each line with who or what made it. A Task's
 * whose kept state changes don't start at its creation says so (`keptFromCreation` false). A
 * discard's paths are listed under its line.
 */
export function historyLines(entries: readonly HistoryEntry[], keptFromCreation = true): string[] {
  return [
    keptFromCreation
      ? "History:"
      : "History since The Office began keeping it (earlier changes weren't kept):",
    ...(entries.length === 0
      ? ["None kept yet."]
      : entries.flatMap((entry) => [
          hasOwnCause(entry)
            ? `- ${entry.at.toISOString()}: ${historyEntryWords(entry)}`
            : `- ${entry.at.toISOString()}: ${historyEntryWords(entry)}, by ${entryCauseWords(entry)}`,
          ...(entry.kind === "git-state-operation" ? entry.paths.map((path) => `  - ${path}`) : []),
          ...(entry.kind === "files-space-changes" ? filesSpaceChangeLines(entry.changes) : []),
        ])),
  ];
}

/**
 * A Task's History as its record words it, from its kept state changes, edits, Auto mode changes,
 * Decisions and actions, and its git-state operations.
 */
export function taskHistoryLines(
  stateChanges: readonly StateChange[],
  edits: readonly RecordEdit[],
  autoModeChanges: readonly AutoModeChange[] = [],
  decisions: readonly AutoModeDecision[] = [],
  actions: readonly AutoModeAction[] = [],
  gitStateOperations: readonly TaskGitStateOperation[] = [],
  filesSpaceChanges: readonly KeptFilesSpaceChanges[] = [],
): string[] {
  const first = stateChanges[0];
  const keptFromCreation = first !== undefined && first.from === undefined;
  return historyLines(
    historyOf(
      stateChanges,
      edits,
      [],
      autoModeChanges,
      decisions,
      actions,
      gitStateOperations,
      filesSpaceChanges,
    ),
    keptFromCreation,
  );
}
