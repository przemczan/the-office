import type {
  BranchState,
  CheckoutKind,
  CheckoutPlace,
  UncommittedPaths,
  WorktreeHead,
} from "../../../projects/index.js";
import type {
  GitStateTask,
  InitiativeGitState,
  ProjectGitState,
  TaskGitState,
} from "../../application/git-state-reading.js";
import type { InitiativeState } from "../../domain/initiative.js";
import { TASK_STATE_NAMES } from "../../domain/task-states.js";

const INITIATIVE_STATE_NAMES: Readonly<Record<InitiativeState, string>> = {
  shaping: "Shaping",
  active: "Active",
  done: "Done",
  dropped: "Dropped",
};

const CHECKOUT_KIND_WORDS: Readonly<Record<CheckoutKind, string>> = {
  "task-worktree": "a Task's worktree",
  throwaway: "a throwaway worktree, such as the environment check's",
  "experiment-worktree": "an Experiment's worktree, which its tries are made in",
  "base-checkout": "the base branch's read-only checkout",
  "initiative-base-checkout": "an Initiative's read-only checkout",
  "test-instance-checkout": "a test instance's checkout",
  "action-run-checkout": "an Action run's checkout",
  "office-clone": "The Office's own clone",
  "own-checkout": "the user's own checkout",
  elsewhere: "a folder elsewhere",
};

/** Lines listed as far as the answer's budget leaves room, then a line saying how many are left out. */
interface ListPart {
  /** The first `lines.length` of `count` items, one line each. */
  readonly lines: readonly string[];
  readonly count: number;
  /** The line saying `leftOut` items aren't listed. */
  readonly leftOutLine: (leftOut: number) => string;
}

type Part = string | ListPart;

/** The most items a list leaves out, for the room its left-out line needs. */
const MOST_LEFT_OUT = 99_999_999;

/** A Task's git state as `read_git_state` answers it, in at most `budget` characters. */
export function taskGitStateWords(state: TaskGitState, budget: number): string {
  const { task, project, branch, worktree, keptRefs } = state;
  return joined(
    [
      `# Git state of Task "${task.title}" (${task.id})`,
      "",
      `- State: ${TASK_STATE_NAMES[task.state]}`,
      `- ${stageRunWords(task)}`,
      `- Project: ${project.name} (${project.id})`,
      ...repositoryWords(state),
      "",
      ...branchWords(branch),
      "",
      ...(worktree === null
        ? ["The Task has no worktree."]
        : [
            `## Worktree ${worktree.folder}`,
            "",
            `- HEAD: ${headWords(worktree.head)}`,
            ...uncommittedWords(worktree.uncommitted),
          ]),
      "",
      "## Kept refs",
      "",
      ...(keptRefs.length === 0
        ? ["None."]
        : keptRefs.map(({ ref, kind, commit }) => `- ${ref} (${kind}) at ${commit}`)),
    ],
    budget,
  );
}

/** An Initiative's git state as `read_git_state` answers it, in at most `budget` characters. */
export function initiativeGitStateWords(state: InitiativeGitState, budget: number): string {
  const { initiative, projects } = state;
  return joined(
    [
      `# Git state of Initiative "${initiative.title}" (${initiative.id}), ${INITIATIVE_STATE_NAMES[initiative.state]}`,
      ...(projects.length === 0 ? ["", "It spans no Project yet: it has no Task."] : []),
      ...projects.flatMap((one) => [
        "",
        `## Project ${one.project.name} (${one.project.id})`,
        "",
        ...repositoryWords(one),
        "",
        ...(one.branch === null
          ? ["No Initiative branch: the Initiative has no Pipeline in this Project."]
          : branchWords(one.branch, "###")),
        "",
        "### Its Tasks",
        "",
        listOf(
          one.tasks.map(
            (task) =>
              `- ${taskWords(task)}; ${
                task.worktree === null
                  ? "no worktree"
                  : `worktree ${task.worktree.folder}, HEAD ${headWords(task.worktree.head)}, ${pathCountWords(task.worktree.uncommittedCount)}`
              }`,
          ),
          one.tasks.length,
          "- ",
          "Tasks",
        ),
      ]),
    ],
    budget,
  );
}

/** A Project's git state as `read_git_state` answers it, in at most `budget` characters. */
export function projectGitStateWords(state: ProjectGitState, budget: number): string {
  const { project, baseBranch, ownCheckout, worktrees } = state;
  return joined(
    [
      `# Git state of Project ${project.name} (${project.id})`,
      "",
      ...repositoryWords(state),
      "",
      ...branchWords(baseBranch, "##", "Base branch"),
      "",
      ...(ownCheckout === null
        ? ["The Project's folder is no working tree git can read."]
        : [
            `## Own checkout ${ownCheckout.folder}, ${CHECKOUT_KIND_WORDS[ownCheckout.kind]}`,
            "",
            `- HEAD: ${headWords(ownCheckout.head)}`,
            ...uncommittedWords(ownCheckout.uncommitted),
          ]),
      "",
      "## Every other worktree of the repository",
      "",
      ...(worktrees.length === 0
        ? ["None."]
        : [
            listOf(
              worktrees.map(
                ({ place, head, uncommittedCount, task }) =>
                  `- ${place.folder}: ${
                    task === null
                      ? placeWords(place)
                      : `${CHECKOUT_KIND_WORDS[place.kind]} of ${taskWords(task)}`
                  }; HEAD ${headWords(head)}, ${pathCountWords(uncommittedCount)}`,
              ),
              worktrees.length,
              "- ",
              "worktrees",
            ),
          ]),
    ],
    budget,
  );
}

function repositoryWords({
  lockHeld,
  fetchProblem,
}: {
  readonly lockHeld: boolean;
  readonly fetchProblem: string | null;
}): string[] {
  return [
    `- Repository lock: ${lockHeld ? "held: work holds or waits for it now" : "free"}`,
    ...(fetchProblem === null
      ? []
      : [`- Fetch failed, so the rest is what is known here: ${fetchProblem}`]),
  ];
}

function branchWords(branch: BranchState, heading = "##", what = "Branch"): string[] {
  const { name, local, remote, toRemote, target, checkedOutIn } = branch;
  return [
    `${heading} ${what} ${name}`,
    "",
    `- Local: ${local ?? "none (not made, or deleted)"}`,
    `- Remote: ${remote === null ? "none known here" : `${remote.name} at ${remote.commit}`}`,
    ...(toRemote === null
      ? []
      : [`- Against its remote copy: ${aheadBehindWords(toRemote.ahead, toRemote.behind)}`]),
    ...(target === null
      ? []
      : [
          `- Against its Target branch ${target.name} at ${target.commit}: ${aheadBehindWords(target.ahead, target.behind)}`,
          ...target.aheadSubjects.map((subject) => `  - ${subject}`),
        ]),
    `- Checked out in: ${checkedOutIn === null ? "nowhere" : `${checkedOutIn.folder}, ${placeWords(checkedOutIn)}`}`,
  ];
}

function placeWords(place: CheckoutPlace): string {
  const words = CHECKOUT_KIND_WORDS[place.kind];
  return place.taskId === null ? words : `${words} (Task ${place.taskId})`;
}

function aheadBehindWords(ahead: number, behind: number): string {
  return `${ahead} ahead, ${behind} behind`;
}

function headWords({ commit, branch }: WorktreeHead): string {
  return branch === null ? `${commit}, detached` : `${commit} on ${branch}`;
}

function taskWords(task: GitStateTask): string {
  return `Task "${task.title}" (${task.id}), ${TASK_STATE_NAMES[task.state]}, ${stageRunWords(task)}`;
}

function stageRunWords({ stageRun }: GitStateTask): string {
  if (stageRun === null) return "no Stage run open";
  const { number, stageName, running } = stageRun;
  return `Stage run ${number} (${stageName}) ${running ? "running" : "open, not running"}`;
}

function pathCountWords(count: number): string {
  if (count === 0) return "nothing uncommitted";
  return count === 1 ? "1 uncommitted path" : `${count} uncommitted paths`;
}

function uncommittedWords({ paths, count }: UncommittedPaths): Part[] {
  if (count === 0) return ["- Uncommitted: nothing"];
  return [
    `- Uncommitted: ${pathCountWords(count)}:`,
    listOf(
      paths.map((path) => `  - ${path}`),
      count,
      "  - ",
      "paths",
    ),
  ];
}

/** `lines`, the first of `count` items, as a list the budget may cut, `indent`ed as they are. */
function listOf(lines: readonly string[], count: number, indent: string, items: string): ListPart {
  return {
    lines,
    count,
    leftOutLine: (leftOut) =>
      `${indent}… and ${leftOut} more ${items}, left out to keep this answer short`,
  };
}

/**
 * The parts as lines, every list cut where the text would pass `budget`, saying how many items it
 * leaves out. Lists take the room left in the order they come.
 */
function joined(parts: readonly Part[], budget: number): string {
  const fixed = parts.filter((part) => typeof part === "string");
  const lists = parts.filter((part) => typeof part !== "string");
  let room =
    budget -
    fixed.join("\n").length -
    lists.reduce((sum, list) => sum + list.leftOutLine(MOST_LEFT_OUT).length + 1, 0);
  return parts
    .flatMap((part) => {
      if (typeof part === "string") return [part];
      const lines: string[] = [];
      for (const line of part.lines) {
        if (line.length + 1 > room) break;
        room -= line.length + 1;
        lines.push(line);
      }
      const leftOut = part.count - lines.length;
      if (leftOut > 0) lines.push(part.leftOutLine(leftOut));
      return lines;
    })
    .join("\n");
}
