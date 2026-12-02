import type {
  PublishBranchAction,
  PublishBranchCommits,
  PublishBranchChoices,
} from "@the-office/contracts";

/** The Publish a branch window's words (screens/publish-a-branch.md). */
export const PUBLISH_A_BRANCH = "Publish a branch";
export const PUBLISH_A_BRANCH_BUTTON = "Publish a branch…";
export const PUBLISH_A_BRANCH_TEXT =
  "Ship a branch without leaving The Office: open a pull request for it, or merge it into another branch. A Publish a branch Task does it.";
export const PUBLISH_REFUSED = "The branch wasn't published";
export const BRANCHES_UNREAD = "The branches can't be read";

export const PROJECT_LABEL = "Project";
export const CHOOSE_PROJECT = "Choose a Project";
export const NO_PROJECT_MATCHES = "No Project matches.";
export const SOURCE_LABEL = "Source branch";
export const TARGET_LABEL = "Target branch";
export const SWAP = "Swap the source and the target";
export const WHAT_TO_DO_LABEL = "What to do";
export const COMMITS_LABEL = "Commits";
export const COMMIT_MESSAGE_LABEL = "Commit message";
export const STAGES_LABEL = "Stages to run";
export const PUBLISH_ALWAYS_RUNS = "Publish always runs.";
export const UNTICKED_STAGES_NOTE =
  "A Stage left unticked ends Skipped as the Task starts; with nothing ticked only Publish runs, so it finishes in seconds. The ticks changed here are for this Task alone.";
export const USED_WHEN_MERGED = "Used when the pull request is merged.";
export const KEEP_COMMITS_MERGE_NOTE = "The target has moved on, so a merge commit joins them.";
export const CHOOSE_A_BRANCH = "Choose a branch";
export const RETRY = "Retry";

export const WHAT_TO_DO_OPTIONS: Readonly<Record<PublishBranchAction, { readonly label: string }>> =
  {
    "open-pull-request": { label: "Open pull request" },
    merge: { label: "Merge" },
  };

export function whatToDoHint(action: PublishBranchAction, source: string, target: string): string {
  const [from, into] = [source || "the source", target || "the target"];
  return action === "open-pull-request"
    ? `Pushes ${from} and opens a pull request into ${into}.`
    : `Lands ${from} on ${into} here, and pushes ${into} when it tracks a remote.`;
}

export const COMMITS_OPTIONS: Readonly<Record<PublishBranchCommits, { readonly label: string }>> = {
  squash: { label: "Squash into one commit" },
  keep: { label: "Keep the commits" },
};

/** The chosen pair's figures the Commits hints use; null until both branches are chosen. */
export interface PairFigures {
  readonly commitCount: number | null;
  readonly targetMovedSinceFork: boolean | null;
}

export function commitsHint(
  commits: PublishBranchCommits,
  source: string,
  target: string,
  { commitCount, targetMovedSinceFork }: PairFigures,
): string {
  if (commits === "squash") return "One commit, with the message below.";
  const unchanged = `The commits of ${source || "the source"} reach ${target || "the target"} unchanged.`;
  const count =
    commitCount === null ? "" : ` ${commitCount} ${commitCount === 1 ? "commit" : "commits"}.`;
  const merge = targetMovedSinceFork === true ? ` ${KEEP_COMMITS_MERGE_NOTE}` : "";
  return `${unchanged}${count}${merge}`;
}

export const WRITE_A_COMMIT_MESSAGE = "Write a commit message.";
export const FINDING_PROJECT = "Choose a Project first.";
export const READING_THE_CHOICES = "Reading the branches…";
export const CHOOSE_A_SOURCE = "Choose the branch to publish.";
export const NO_PROJECT_TO_PUBLISH_IN = "There is no Project to publish a branch in.";

export function pipelineProblemTitle(projectName: string): string {
  return `${projectName}'s Pipeline for publishing a branch can't be followed`;
}
export const PIPELINE_SETTING_LINK = "Pipeline for publishing a branch setting";

/** The notice of a Task that started. */
export function publishingNotice(source: string, target: string): string {
  return `Publishing ${source} into ${target}.`;
}
export const OPEN_THE_TASK = "Open the Task";

export function queuedNotice(place: number, reasons: readonly string[]): string {
  return `Queued, place ${place}: ${reasons.join(" ")}`;
}

export function notStartedNotice(reasons: readonly string[]): string {
  return `The Task was made but didn't start: ${reasons.join(" ")} It stays Ready.`;
}

/** What the choice so far needs, as the button's own state. */
export interface PublishChoice {
  readonly projectId: string;
  readonly source: string;
  readonly commits: PublishBranchCommits;
  readonly commitMessage: string;
}

/**
 * Why the button is off, the first reason in the order the fields come, or undefined when it can be
 * pressed. The service checks again when it is pressed.
 */
export function whyPublishDisabled(
  choice: PublishChoice,
  choices: PublishBranchChoices | undefined,
): string | undefined {
  if (choice.projectId === "") return FINDING_PROJECT;
  if (choices === undefined) return READING_THE_CHOICES;
  if (choice.source === "") return CHOOSE_A_SOURCE;
  if (choices.sourceRefusal !== null) return choices.sourceRefusal;
  if (choices.targetRefusal !== null) return choices.targetRefusal;
  if ("problem" in choices.pipeline) return choices.pipeline.problem;
  if (choice.commits === "squash" && choice.commitMessage.trim() === "") {
    return WRITE_A_COMMIT_MESSAGE;
  }
  return undefined;
}
