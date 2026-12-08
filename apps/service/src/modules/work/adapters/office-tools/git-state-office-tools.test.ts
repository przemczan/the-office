import { describe, expect, it } from "vitest";
import type {
  InitiativeGitState,
  ProjectGitState,
  TaskGitState,
} from "../../application/git-state-reading.js";
import { gitStateSubjectOf } from "./git-state-office-tools.js";
import {
  initiativeGitStateWords,
  projectGitStateWords,
  taskGitStateWords,
} from "./git-state-words.js";
import { WorkToolRefused } from "./work-tool-answers.js";

const TASK_ID = "6b0c1d2e-3f40-4a5b-8c6d-7e8f90a1b2c3";
const TIP = "a".repeat(40);
const ORIGIN_TIP = "b".repeat(40);
const MAIN = "c".repeat(40);
const KEPT = "d".repeat(40);
const WORKTREE = `/data/worktrees/shop/${TASK_ID}`;
const BUDGET = 25_000;

const WORKTREE_STATE = {
  folder: WORKTREE,
  head: { commit: TIP, branch: `office/${TASK_ID}` },
  uncommitted: { paths: ["src/login.ts", "notes.txt"], count: 2 },
};

const TASK_STATE: TaskGitState = {
  task: {
    id: TASK_ID,
    title: "Fix the login redirect",
    state: "waiting-on-you",
    stageRun: { number: 3, stageName: "Review", running: false },
  },
  project: { id: "shop", name: "Shop" },
  lockHeld: true,
  fetchProblem: null,
  branch: {
    name: `office/${TASK_ID}`,
    local: TIP,
    remote: { name: `origin/office/${TASK_ID}`, commit: ORIGIN_TIP },
    toRemote: { ahead: 2, behind: 0 },
    target: {
      name: "main",
      commit: MAIN,
      ahead: 2,
      behind: 1,
      aheadSubjects: ["Fix the redirect", "Test the redirect"],
    },
    checkedOutIn: { folder: WORKTREE, kind: "task-worktree", taskId: TASK_ID },
  },
  worktree: WORKTREE_STATE,
  keptRefs: [{ ref: `refs/office/started-over/${TASK_ID}/1`, kind: "started-over", commit: KEPT }],
};

describe("read_git_state's input", () => {
  it.each([
    ["none", {}],
    ["two", { taskId: TASK_ID, projectId: "shop" }],
    ["three", { taskId: TASK_ID, initiativeId: "one", projectId: "shop" }],
  ])("refuses %s of the ids", (_, input) => {
    expect(() => gitStateSubjectOf(input)).toThrow(
      new WorkToolRefused("Give exactly one of taskId, initiativeId or projectId."),
    );
  });

  it("takes exactly one", () => {
    expect(gitStateSubjectOf({ initiativeId: "one", fetch: true })).toEqual({
      kind: "initiative",
      id: "one",
    });
  });
});

describe("read_git_state's answer", () => {
  it("words a Task's state with full commits and exact paths", () => {
    expect(taskGitStateWords(TASK_STATE, BUDGET)).toBe(
      [
        `# Git state of Task "Fix the login redirect" (${TASK_ID})`,
        "",
        "- State: Waiting on you",
        "- Stage run 3 (Review) open, not running",
        "- Project: Shop (shop)",
        "- Repository lock: held: work holds or waits for it now",
        "",
        `## Branch office/${TASK_ID}`,
        "",
        `- Local: ${TIP}`,
        `- Remote: origin/office/${TASK_ID} at ${ORIGIN_TIP}`,
        "- Against its remote copy: 2 ahead, 0 behind",
        `- Against its Target branch main at ${MAIN}: 2 ahead, 1 behind`,
        "  - Fix the redirect",
        "  - Test the redirect",
        `- Checked out in: ${WORKTREE}, a Task's worktree (Task ${TASK_ID})`,
        "",
        `## Worktree ${WORKTREE}`,
        "",
        `- HEAD: ${TIP} on office/${TASK_ID}`,
        "- Uncommitted: 2 uncommitted paths:",
        "  - src/login.ts",
        "  - notes.txt",
        "",
        "## Kept refs",
        "",
        `- refs/office/started-over/${TASK_ID}/1 (started-over) at ${KEPT}`,
      ].join("\n"),
    );
  });

  it("cuts the paths where the answer would pass its budget, saying how many it leaves out", () => {
    const paths = Array.from({ length: 500 }, (_, index) => `src/generated/file-${index}.ts`);
    const many: TaskGitState = {
      ...TASK_STATE,
      worktree: { ...WORKTREE_STATE, uncommitted: { paths, count: 1200 } },
    };

    const words = taskGitStateWords(many, 5_000);
    const listed = words.split("\n").filter((line) => line.startsWith("  - src/generated/"));

    expect(words.length).toBeLessThanOrEqual(5_000);
    expect(listed.length).toBeGreaterThan(0);
    expect(words).toContain(
      `  - … and ${1200 - listed.length} more paths, left out to keep this answer short`,
    );
    expect(taskGitStateWords(many, BUDGET)).toContain(
      "  - … and 700 more paths, left out to keep this answer short",
    );
  });

  it("words an Initiative's branch per Project and each Task's worktree in one line", () => {
    const state: InitiativeGitState = {
      initiative: { id: "one", title: "Usage exports", state: "active" },
      projects: [
        {
          project: { id: "shop", name: "Shop" },
          lockHeld: false,
          fetchProblem: "fatal: could not read from remote repository",
          branch: {
            name: "initiative/usage-exports",
            local: TIP,
            remote: null,
            toRemote: null,
            target: { name: "main", commit: MAIN, ahead: 1, behind: 0, aheadSubjects: ["Add"] },
            checkedOutIn: null,
          },
          tasks: [
            {
              ...TASK_STATE.task,
              stageRun: null,
              worktree: {
                folder: WORKTREE,
                head: { commit: TIP, branch: null },
                uncommittedCount: 3,
              },
            },
          ],
        },
        {
          project: { id: "docs", name: "Docs" },
          lockHeld: false,
          fetchProblem: null,
          branch: null,
          tasks: [
            { id: "t2", title: "Write it up", state: "backlog", stageRun: null, worktree: null },
          ],
        },
      ],
    };

    expect(initiativeGitStateWords(state, BUDGET)).toBe(
      [
        '# Git state of Initiative "Usage exports" (one), Active',
        "",
        "## Project Shop (shop)",
        "",
        "- Repository lock: free",
        "- Fetch failed, so the rest is what is known here: fatal: could not read from remote repository",
        "",
        "### Branch initiative/usage-exports",
        "",
        `- Local: ${TIP}`,
        "- Remote: none known here",
        `- Against its Target branch main at ${MAIN}: 1 ahead, 0 behind`,
        "  - Add",
        "- Checked out in: nowhere",
        "",
        "### Its Tasks",
        "",
        `- Task "Fix the login redirect" (${TASK_ID}), Waiting on you, no Stage run open; worktree ${WORKTREE}, HEAD ${TIP}, detached, 3 uncommitted paths`,
        "",
        "## Project Docs (docs)",
        "",
        "- Repository lock: free",
        "",
        "No Initiative branch: the Initiative has no Pipeline in this Project.",
        "",
        "### Its Tasks",
        "",
        '- Task "Write it up" (t2), Backlog, no Stage run open; no worktree',
      ].join("\n"),
    );
  });

  it("words a Project's base branch, its own checkout and every other worktree", () => {
    const state: ProjectGitState = {
      project: { id: "shop", name: "Shop" },
      lockHeld: false,
      fetchProblem: null,
      baseBranch: {
        name: "main",
        local: MAIN,
        remote: { name: "origin/main", commit: ORIGIN_TIP },
        toRemote: { ahead: 0, behind: 4 },
        target: null,
        checkedOutIn: {
          folder: "/data/repositories/github.com/me/shop",
          kind: "office-clone",
          taskId: null,
        },
      },
      ownCheckout: {
        folder: "/data/repositories/github.com/me/shop",
        kind: "office-clone",
        head: { commit: MAIN, branch: "main" },
        uncommitted: { paths: ["package-lock.json"], count: 1 },
      },
      worktrees: [
        {
          place: { folder: WORKTREE, kind: "task-worktree", taskId: TASK_ID },
          folder: WORKTREE,
          head: { commit: TIP, branch: `office/${TASK_ID}` },
          uncommittedCount: 0,
          task: {
            ...TASK_STATE.task,
            state: "in-progress",
            stageRun: { number: 4, stageName: "Fix", running: true },
          },
        },
        {
          place: { folder: "/data/bases/shop", kind: "base-checkout", taskId: null },
          folder: "/data/bases/shop",
          head: { commit: MAIN, branch: null },
          uncommittedCount: 0,
          task: null,
        },
      ],
    };

    expect(projectGitStateWords(state, BUDGET)).toBe(
      [
        "# Git state of Project Shop (shop)",
        "",
        "- Repository lock: free",
        "",
        "## Base branch main",
        "",
        `- Local: ${MAIN}`,
        `- Remote: origin/main at ${ORIGIN_TIP}`,
        "- Against its remote copy: 0 ahead, 4 behind",
        "- Checked out in: /data/repositories/github.com/me/shop, The Office's own clone",
        "",
        "## Own checkout /data/repositories/github.com/me/shop, The Office's own clone",
        "",
        `- HEAD: ${MAIN} on main`,
        "- Uncommitted: 1 uncommitted path:",
        "  - package-lock.json",
        "",
        "## Every other worktree of the repository",
        "",
        `- ${WORKTREE}: a Task's worktree of Task "Fix the login redirect" (${TASK_ID}), In progress, Stage run 4 (Fix) running; HEAD ${TIP} on office/${TASK_ID}, nothing uncommitted`,
        `- /data/bases/shop: the base branch's read-only checkout; HEAD ${MAIN}, detached, nothing uncommitted`,
      ].join("\n"),
    );
  });

  it("cuts the worktrees where a Project's answer would pass its budget, saying how many", () => {
    const worktrees = Array.from({ length: 300 }, (_, index) => {
      const folder = `/data/worktrees/shop/${String(index).padStart(36, "0")}`;
      return {
        place: { folder, kind: "throwaway" as const, taskId: null },
        folder,
        head: { commit: TIP, branch: null },
        uncommittedCount: 0,
        task: null,
      };
    });
    const state: ProjectGitState = {
      project: { id: "shop", name: "Shop" },
      lockHeld: false,
      fetchProblem: null,
      baseBranch: { ...TASK_STATE.branch, name: "main", target: null },
      ownCheckout: null,
      worktrees,
    };

    const words = projectGitStateWords(state, BUDGET);
    const listed = words.split("\n").filter((line) => line.startsWith("- /data/worktrees/"));

    expect(words.length).toBeLessThanOrEqual(BUDGET);
    expect(listed.length).toBeGreaterThan(0);
    expect(words).toContain(
      `- … and ${300 - listed.length} more worktrees, left out to keep this answer short`,
    );
  });
});
