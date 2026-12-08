import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import type { NamedGitStateOperation, Role, TaskSummary } from "@the-office/contracts";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { roleQueries } from "../../api/people.ts";
import { projectQueries } from "../../api/projects.ts";
import { taskQueries } from "../../api/work.ts";
import { GitOperationsBlock } from "./git-operations-block.tsx";
import { allowedByWords, beforeAfterWords, madeByWords } from "./git-operation-words.ts";
import { aGitOperation, aTask, PROJECT, uuid } from "./overview/overview.fixtures.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => document.body.replaceChildren());

const ROLES = [
  { key: "devops", letGoAt: null, card: { name: "Nina" } },
  { key: "cto", letGoAt: null, card: { name: "Grace" } },
] as unknown as Role[];

const TASK = uuid(30);
const TASKS: TaskSummary[] = [aTask(TASK, { title: "Tidy the basket" })];

/** The block in a router of its own, its reads answered from the cache, or failing. */
async function shown(operations: readonly NamedGitStateOperation[] | Error): Promise<HTMLElement> {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity, enabled: false } },
  });
  queryClient.setQueryData(roleQueries.list().queryKey, ROLES);
  queryClient.setQueryData(taskQueries.list().queryKey, TASKS);
  const operationsKey = projectQueries.gitStateOperations(PROJECT.id).queryKey;
  if (operations instanceof Error) {
    await queryClient
      .fetchQuery({ queryKey: operationsKey, queryFn: () => Promise.reject(operations) })
      .catch(() => undefined);
  } else {
    queryClient.setQueryData(operationsKey, { operations: [...operations] });
  }
  const rootRoute = createRootRoute({ component: () => <GitOperationsBlock project={PROJECT} /> });
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  const page = document.createElement("div");
  document.body.append(page);
  await act(async () => {
    createRoot(page).render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
  });
  return page;
}

function linesOf(page: HTMLElement): HTMLElement[] {
  return [...page.querySelectorAll<HTMLElement>("ul[aria-label='Git operations'] > li")];
}

const PATHS = Array.from({ length: 25 }, (_, index) => `src/file-${index + 1}.ts`);

describe("the Git operations block", () => {
  it("says plainly that none has run", async () => {
    const page = await shown([]);

    expect(page.textContent).toContain("No git operation has run for this Project yet.");
    expect(page.textContent).toContain("Git operations");
  });

  it("says why the operations weren't read", async () => {
    const page = await shown(new Error("The service didn't answer."));

    expect(page.querySelector("[role='alert']")?.textContent).toBe("The service didn't answer.");
  });

  it("lists each operation with its outcome, who made, asked for and allowed it, and why", async () => {
    const page = await shown([
      aGitOperation(uuid(1), {
        operation: "release-worktree",
        taskId: TASK,
        folder: "/data/worktrees/shop/tidy",
        branch: "office/tidy",
        before: { head: "1".repeat(40), branch: "office/tidy" },
        after: { head: null, branch: "office/tidy" },
        askedBy: uuid(90),
        askedByName: "Ann Lee",
        allowedBy: uuid(91),
        allowedByName: "Bo Ek",
        why: "Free the disk",
      }),
      aGitOperation(uuid(2), { outcome: "started", after: null, allowedBy: "cto" }),
      aGitOperation(uuid(3), {
        operation: "detach-office-clone",
        outcome: "failed",
        after: null,
        detail: "fatal: index.lock exists",
      }),
      aGitOperation(uuid(4), {
        operation: "discard-clone-changes",
        outcome: "interrupted",
        after: null,
        madeBy: { kind: "user", userId: uuid(90) },
        madeByName: "Ann Lee",
        before: { head: "2".repeat(40), branch: "main", paths: PATHS },
      }),
    ]);

    const [release, running, failed, interrupted] = linesOf(page);
    expect(release?.textContent).toContain("Release worktree");
    expect(release?.textContent).toContain("Done");
    expect(release?.textContent).toContain("By Nina · Asked by Ann Lee · Allowed by Bo Ek");
    expect(release?.textContent).toContain("Why: Free the disk");
    expect(release?.textContent).toContain(
      "Before: office/tidy at 111111111111 → after: released · in /data/worktrees/shop/tidy",
    );
    expect(release?.querySelector("a")?.textContent).toBe("Tidy the basket");
    expect(release?.querySelector("a")?.getAttribute("href")).toBe(`/tasks/${TASK}`);

    expect(running?.textContent).toContain("Fast-forward branch");
    expect(running?.textContent).toContain("Running");
    expect(running?.textContent).toContain("Allowed by Grace");
    expect(running?.querySelector("a")).toBeNull();

    expect(failed?.textContent).toContain("Detach The Office's clone");
    expect(failed?.textContent).toContain("Failed");
    expect(failed?.textContent).toContain("Allowed by their Authority");
    expect(failed?.querySelector("pre")?.textContent).toBe("fatal: index.lock exists");

    expect(interrupted?.textContent).toContain("Discard uncommitted changes in The Office's clone");
    expect(interrupted?.textContent).toContain("Didn't finish");
    expect(interrupted?.textContent).toContain("By Ann Lee");
    expect(interrupted?.textContent).not.toContain("Allowed by");
    expect(interrupted?.textContent).toContain("The Office stopped while it ran.");
    expect(interrupted?.querySelectorAll("ul[aria-label='Paths'] > li")).toHaveLength(20);
    expect(interrupted?.querySelector("details summary")?.textContent).toBe("and 5 more");
  });
});

describe("git operation words", () => {
  it("names who made it: a person by their Role's name, a user by name, a gone user plainly", () => {
    expect(madeByWords(aGitOperation("a"), ROLES)).toBe("Nina");
    expect(
      madeByWords(aGitOperation("a", { madeBy: { kind: "person", roleKey: "x" } }), ROLES),
    ).toBe("x");
    expect(
      madeByWords(
        aGitOperation("a", { madeBy: { kind: "user", userId: "u" }, madeByName: null }),
        ROLES,
      ),
    ).toBe("a former user");
  });

  it("says who allowed it: a user, a Consultant, or their Authority", () => {
    expect(allowedByWords(aGitOperation("a", { allowedBy: "u", allowedByName: "Bo" }), ROLES)).toBe(
      "Allowed by Bo",
    );
    expect(allowedByWords(aGitOperation("a", { allowedBy: "cto" }), ROLES)).toBe(
      "Allowed by Grace",
    );
    expect(allowedByWords(aGitOperation("a"), ROLES)).toBe("Allowed by their Authority");
  });

  it("words the state before and after", () => {
    expect(beforeAfterWords(aGitOperation("a"))).toBe(
      "Before: main at aaaaaaaaaaaa → after: main at bbbbbbbbbbbb",
    );
    expect(
      beforeAfterWords(
        aGitOperation("a", {
          operation: "detach-office-clone",
          after: { head: "a".repeat(40), branch: null },
        }),
      ),
    ).toBe("Before: main at aaaaaaaaaaaa → after: detached at aaaaaaaaaaaa");
  });
});
