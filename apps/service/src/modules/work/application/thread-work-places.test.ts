import { describe, expect, it } from "vitest";
import type { Task } from "../domain/task.js";
import { aTask } from "../domain/work.fixtures.js";
import type {
  FilesSpaceLinkOwner,
  FilesSpaceLinkRepository,
} from "../ports/files-space-link-repository.js";
import type { TaskRepository } from "../ports/task-repository.js";
import {
  ProjectWorktreesForTests,
  SessionInitiativesForTests,
  SessionTasksForTests,
} from "../ports/work-ports.fixtures.js";
import { ThreadWorkPlaces, ThreadWorktrees } from "./thread-work-places.js";

const at = (minute: number) => new Date(`2026-12-10T08:${String(minute).padStart(2, "0")}:00.000Z`);
const alone = aTask({ id: "alone", projectId: "web", initiativeId: undefined });
const firmwareTask = aTask({
  id: "fw",
  projectId: "firmware",
  initiativeId: "sync",
  createdAt: at(1),
});
const webTask = aTask({ id: "w", projectId: "web", initiativeId: "sync", createdAt: at(2) });
const secondFirmware = aTask({
  id: "fw2",
  projectId: "firmware",
  initiativeId: "sync",
  createdAt: at(3),
});
const every: readonly Task[] = [alone, firmwareTask, webTask, secondFirmware];

const taskRepository = {
  find: async (id: string) => every.find((task) => task.id === id),
  inInitiatives: async (ids: readonly string[] = []) =>
    every.filter((task) => task.initiativeId !== undefined && ids.includes(task.initiativeId)),
} as unknown as TaskRepository;

/** What users linked, by owner as `kind:id`; the owners each call asked about, in order. */
function linksFor(linked: ReadonlyMap<string, readonly string[]>) {
  const asked: string[][] = [];
  const links = {
    userLinksOf: async (owners: readonly FilesSpaceLinkOwner[]) => {
      const keys = owners.map((owner) =>
        owner.kind === "task"
          ? `task:${owner.taskId}`
          : owner.kind === "initiative"
            ? `initiative:${owner.initiativeId}`
            : `idea:${owner.ideaId}`,
      );
      asked.push(keys);
      return keys.flatMap((key) =>
        (linked.get(key) ?? []).map((entryId) => ({ filesSpaceId: "space", entryId })),
      );
    },
  } as unknown as FilesSpaceLinkRepository;
  return { links, asked };
}

function placesFor(linked: ReadonlyMap<string, readonly string[]> = new Map()) {
  const sessionTasks = new SessionTasksForTests();
  const sessionInitiatives = new SessionInitiativesForTests();
  const { links, asked } = linksFor(linked);
  return {
    sessionTasks,
    sessionInitiatives,
    asked,
    places: new ThreadWorkPlaces(sessionTasks, sessionInitiatives, taskRepository, links),
  };
}

describe("ThreadWorkPlaces", () => {
  it("gives a Task's own Project, with no linked entries when users linked none", async () => {
    const { sessionTasks, places } = placesFor();
    sessionTasks.tasks.set("s", "alone");

    expect(await places.ofSession("s")).toEqual({
      work: { kind: "task", id: "alone" },
      projectIds: ["web"],
      linkedEntries: [],
    });
  });

  it("gives a Task of an Initiative every Project the Initiative spans", async () => {
    const { sessionTasks, places } = placesFor();
    sessionTasks.tasks.set("s", "w");

    expect((await places.ofSession("s"))?.projectIds).toEqual(["firmware", "web"]);
  });

  it("gives an Initiative's Thread every Project it spans", async () => {
    const { sessionInitiatives, places } = placesFor();
    sessionInitiatives.initiatives.set("s", "sync");

    expect(await places.ofSession("s")).toEqual({
      work: { kind: "initiative", id: "sync" },
      projectIds: ["firmware", "web"],
      linkedEntries: [],
    });
  });

  it("widens a Task's work by what users linked to it and to its Initiative", async () => {
    const { sessionTasks, places, asked } = placesFor(
      new Map([
        ["task:w", ["report"]],
        ["initiative:sync", ["designs"]],
        ["task:fw", ["firmware-notes"]],
      ]),
    );
    sessionTasks.tasks.set("s", "w");

    expect((await places.ofSession("s"))?.linkedEntries).toEqual([
      { filesSpaceId: "space", entryId: "report" },
      { filesSpaceId: "space", entryId: "designs" },
    ]);
    expect(asked).toEqual([["task:w", "initiative:sync"]]);
  });

  it("widens an Initiative's work by its own links alone", async () => {
    const { sessionInitiatives, places, asked } = placesFor(
      new Map([
        ["initiative:sync", ["designs"]],
        ["task:w", ["report"]],
      ]),
    );
    sessionInitiatives.initiatives.set("s", "sync");

    expect((await places.ofSession("s"))?.linkedEntries).toEqual([
      { filesSpaceId: "space", entryId: "designs" },
    ]);
    expect(asked).toEqual([["initiative:sync"]]);
  });

  it("reads the links again at each call, so a removed one leaves the places", async () => {
    const linked = new Map([["task:alone", ["report"]]]);
    const { places } = placesFor(linked);

    expect((await places.ofWork({ kind: "task", id: "alone" })).linkedEntries).toHaveLength(1);
    linked.delete("task:alone");
    expect((await places.ofWork({ kind: "task", id: "alone" })).linkedEntries).toEqual([]);
  });

  it("gives nothing for a chat's session", async () => {
    const { places } = placesFor();

    expect(await places.ofSession("chat")).toBeUndefined();
  });

  it("reads the same places from the work itself", async () => {
    const { places } = placesFor();

    expect(await places.ofWork({ kind: "task", id: "fw" })).toEqual({
      work: { kind: "task", id: "fw" },
      projectIds: ["firmware", "web"],
      linkedEntries: [],
    });
    expect((await places.ofWork({ kind: "initiative", id: "none-yet" })).projectIds).toEqual([]);
    expect((await places.ofWork({ kind: "task", id: "gone" })).projectIds).toEqual([]);
  });
});

/** A session on the Task `alone`, its worktree on disk or not. */
function worktreesFor(onDisk: boolean) {
  const sessionTasks = new SessionTasksForTests();
  sessionTasks.tasks.set("s", "alone");
  const worktrees = new ProjectWorktreesForTests();
  if (onDisk) worktrees.opened.push("web/alone");
  return {
    worktrees,
    threadWorktrees: new ThreadWorktrees(sessionTasks, taskRepository, worktrees),
  };
}

describe("ThreadWorktrees", () => {
  it("gives the session's Task's worktree when it is on disk", async () => {
    const { threadWorktrees } = worktreesFor(true);

    expect(await threadWorktrees.ofSession("s")).toEqual({ path: "/worktrees/web/alone" });
  });

  it("gives none without a worktree on disk, and never makes one", async () => {
    const { threadWorktrees, worktrees } = worktreesFor(false);

    expect(await threadWorktrees.ofSession("s")).toBeUndefined();
    expect(worktrees.opened).toEqual([]);
  });

  it("gives none for a session on no Task", async () => {
    const { threadWorktrees } = worktreesFor(true);

    expect(await threadWorktrees.ofSession("chat")).toBeUndefined();
  });
});
