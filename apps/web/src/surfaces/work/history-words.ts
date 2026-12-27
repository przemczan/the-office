import type { EditedField, History, HistoryEntry } from "@the-office/contracts";
import { CHANGE_VERBS } from "../../shell/files-spaces/files-space-words.ts";
import { TASK_STATE_NAMES } from "../../shell/work/work-words.ts";
import { autoModeWords } from "./auto-mode-words.ts";
import { momentWords } from "../../shell/time.ts";

/** Each field whose edits a History keeps, as the record's blocks name it. */
export const EDITED_FIELD_NAMES: Readonly<Record<Exclude<EditedField, "dropped">, string>> = {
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

/**
 * One line of a History, without its time: "Moved from Ready to Planning by the user Ann Lee",
 * "Created in Backlog by …", "Title edited by the person in the Role planner".
 */
export function historyEntryWords(entry: HistoryEntry): string {
  if (entry.kind === "captured") return `Captured by ${entry.by}`;
  if (entry.kind === "edit") {
    return entry.field === "dropped"
      ? `Dropped by ${entry.by}`
      : `${EDITED_FIELD_NAMES[entry.field]} edited by ${entry.by}`;
  }
  if (entry.kind === "attachment-removal")
    return `Attachment “${entry.name}” removed by ${entry.by}`;
  if (entry.kind === "auto-mode") return autoModeWords.historyLine(entry.autoMode, entry.by);
  if (entry.kind === "decision") return decisionWords(entry);
  if (entry.kind === "auto-mode-action") return autoModeActionWords(entry);
  if (entry.kind === "git-state-operation") return gitStateOperationWords(entry);
  if (entry.kind === "files-space-changes") return filesSpaceChangesWords(entry);
  if (entry.kind === "wait") return waitWords(entry);
  if (entry.kind === "roadmap") return roadmapWords(entry);
  const to = TASK_STATE_NAMES[entry.to];
  return entry.from === null
    ? `Created in ${to} by ${entry.by}`
    : `Moved from ${TASK_STATE_NAMES[entry.from]} to ${to} by ${entry.by}`;
}

/** A change of an Idea's or an Initiative's waits, in the spec's words (2.1.4, "Waits for"). */
function waitWords({
  change,
  name,
  ideaTitle,
  by,
}: Extract<HistoryEntry, { kind: "wait" }>): string {
  switch (change) {
    case "added":
      return `Now waits for ${name} by ${by}`;
    case "removed":
      return `No longer waits for ${name} by ${by}`;
    case "carried-over":
      return `Waits carried over from the Idea ${ideaTitle ?? name} by ${by}`;
    case "replaced":
      return `Now waits for ${name}, in place of the Idea ${ideaTitle ?? ""}, by ${by}`;
    case "removed-on-shaping":
      return `No longer waits for ${name}: it was shaped into a Task, by ${by}`;
  }
}

/** A move into or out of a Roadmap, in the spec's words (2.1.7, "Items"). */
function roadmapWords({
  change,
  roadmapName,
  by,
}: Extract<HistoryEntry, { kind: "roadmap" }>): string {
  switch (change) {
    case "added":
      return `Added to the Roadmap ${roadmapName} by ${by}`;
    case "taken-out":
      return `Taken out of the Roadmap ${roadmapName} by ${by}`;
    case "took-idea-place":
      return `Took the Idea's place in the Roadmap ${roadmapName}`;
    case "left-on-shaping":
      return `Left the Roadmap ${roadmapName} as it was shaped`;
  }
}

export type FilesSpaceChangesEntry = Extract<HistoryEntry, { kind: "files-space-changes" }>;
export type FilesSpaceChangeShown = FilesSpaceChangesEntry["changes"][number];

/**
 * An Agent's changes in the Files spaces in one Stage run or turn, without its files: "the person
 * in the Role developer changed 3 files in the Files spaces". Each file counts once, however often
 * it changed; changes that name no file (the bin emptied, a storage changed) aren't counted.
 */
function filesSpaceChangesWords({ by, changes }: FilesSpaceChangesEntry): string {
  const files = new Set(
    changes.flatMap(({ filesSpaceId, entryId, path }) =>
      path === null ? [] : [entryId ?? `${filesSpaceId}/${path}`],
    ),
  ).size;
  if (files === 0) return `${by} changed the Files spaces`;
  return `${by} changed ${filesWords(files)} in the Files spaces`;
}

/** One change's words, as its row lists it: "uploaded Specs/a.md", "moved a.md to Archive/a.md". */
export function filesSpaceChangeWords({ change, path, toPath }: FilesSpaceChangeShown): string {
  const verb = CHANGE_VERBS[change];
  if (path === null) return verb;
  return toPath === null ? `${verb} ${path}` : `${verb} ${path} to ${toPath}`;
}

type AutoModeActionEntry = Extract<HistoryEntry, { kind: "auto-mode-action" }>;

const SHORT_COMMIT_LENGTH = 8;

/** A merge Publish made in Auto mode: where it landed, the commit, and what it took the place of. */
function autoModeActionWords({
  into,
  remote,
  commit,
  subject,
  overrodePullRequest,
}: AutoModeActionEntry): string {
  const short = commit.slice(0, SHORT_COMMIT_LENGTH);
  const landed =
    subject === null
      ? `Merged into ${into} on ${remote}, which is now at ${short}`
      : `Merged into ${into} on ${remote} as one commit ${short}`;
  return `${landed}, by Auto mode${overrodePullRequest ? " (the Project publishes by pull request)" : ""}`;
}

type GitStateOperationEntry = Extract<HistoryEntry, { kind: "git-state-operation" }>;

function filesWords(count: number): string {
  return count === 1 ? "1 file" : `${count} files`;
}

/**
 * A git-state operation on the Task's worktree, as the service words it: "Worktree released by …:
 * <why>", "Uncommitted changes discarded (2 files) by …: <why>", and while it runs, failed or
 * didn't finish, "Worktree release by …: <why> — failed: <git's words>".
 */
function gitStateOperationWords(entry: GitStateOperationEntry): string {
  const who = [
    entry.by,
    ...(entry.askedBy === null ? [] : [`asked by ${entry.askedBy}`]),
    ...(entry.allowedBy === null ? [] : [`allowed by ${entry.allowedBy}`]),
  ].join(", ");
  const files = filesWords(entry.paths.length);
  if (entry.outcome === "done") {
    const done =
      entry.operation === "release-worktree"
        ? "Worktree released"
        : `Uncommitted changes discarded (${files})`;
    return `${done} by ${who}: ${entry.why}`;
  }
  const move =
    entry.operation === "release-worktree"
      ? "Worktree release"
      : `Discard of uncommitted changes (${files})`;
  const how = {
    started: "running",
    failed: entry.detail === null ? "failed" : `failed: ${entry.detail}`,
    interrupted: "didn't finish: The Office stopped while it ran",
  }[entry.outcome];
  return `${move} by ${who}: ${entry.why} — ${how}`;
}

type DecisionEntry = Extract<HistoryEntry, { kind: "decision" }>;

/**
 * A Decision routed in Auto mode: to whom it was put, each pass-on with its category, and who
 * answered it.
 */
function decisionWords({
  topicWords,
  putTo,
  passedOn,
  answered,
  question,
  choice,
  closedAt,
}: DecisionEntry): string {
  const words = [
    putTo === null
      ? `Decision about ${topicWords} waited on you in Auto mode`
      : `Decision about ${topicWords} put to ${putTo} in Auto mode`,
    ...passedOn.map(
      ({ name, criticalWords }) =>
        `passed on by ${name}${criticalWords === null ? "" : ` to you as critical, ${criticalWords}`}`,
    ),
    ...(answered === null ? [] : [`answered by ${answered.by}`]),
    ...(closedAt ? ["closed unanswered"] : []),
  ].join(", ");
  const asked = question ? ` (${question})` : "";
  const chose = answered !== null && choice ? `: chose ${choice}` : "";
  return `${words}${asked}${chose}`;
}

/** The folded line: "Nothing yet", or "3 changes · last 14:02". */
export function historySummary(history: History | undefined, now: Date = new Date()): string {
  if (history === undefined) return "";
  const last = history.at(-1);
  if (last === undefined) return "Nothing yet";
  const count = history.length === 1 ? "1 change" : `${history.length} changes`;
  return `${count} · last ${momentWords(last.at, now)}`;
}
