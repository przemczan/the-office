import { realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { Injectable } from "@nestjs/common";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import type { Project } from "../domain/project.js";
import { Git, type GitVariables } from "../ports/git.js";
import { Worktrees } from "./worktrees.js";

/**
 * Who has a Target branch checked out, as a merge into it sees it (spec §5.5, "A Publish a branch
 * Task's Target branch").
 */
export type TargetBranchCheckout =
  | { readonly kind: "none" }
  /** The Project's own checkout, a clone The Office made in its repositories folder. */
  | { readonly kind: "office-clone"; readonly folder: string; readonly clean: boolean }
  /** The Project's own checkout, the user's, outside The Office's folders. */
  | { readonly kind: "own-checkout"; readonly folder: string }
  | { readonly kind: "task-worktree"; readonly folder: string }
  | { readonly kind: "elsewhere"; readonly folder: string };

/** How a refusal ends: "try again" in the Publish a branch window, "run Publish again" at Publish. */
export type RetryWords = "try again" | "run Publish again";

/**
 * Frees a Target branch for a Publish a branch Task's merge (spec §5.5, "A Publish a branch Task's
 * Target branch"): a branch checked out nowhere is free; one checked out in the Project's own
 * checkout when The Office cloned it into its repositories folder and nothing there is uncommitted
 * is freed by detaching that checkout at its commit, so its files stay as they are; one checked
 * out anywhere else is refused, as a ref moved under a working copy would corrupt it.
 */
@Injectable()
export class TargetBranchCheckouts {
  constructor(
    private readonly git: Git,
    private readonly worktrees: Worktrees,
    private readonly officeData: OfficeDataDirectory,
  ) {}

  /** Who has `target` checked out now. */
  async of(
    project: Project,
    target: string,
    variables: GitVariables,
  ): Promise<TargetBranchCheckout> {
    const folder = await this.git.worktreeOf(project.path, target);
    if (folder === undefined) return { kind: "none" };
    return this.checkoutIn(project, folder, variables);
  }

  /** What the checkout at `folder`, which has a branch of the Project checked out, is. */
  async checkoutIn(
    project: Project,
    folder: string,
    variables: GitVariables,
  ): Promise<TargetBranchCheckout> {
    const [real, ownCheckout, repositories] = await Promise.all([
      realPathOf(folder),
      realPathOf(project.path),
      realPathOf(this.officeData.folder("repositories")),
    ]);
    if (real === ownCheckout) {
      if (!isInside(repositories, real)) return { kind: "own-checkout", folder: real };
      const clean = !(await this.git.hasUncommittedChanges(real, variables));
      return { kind: "office-clone", folder: real, clean };
    }
    if ((await this.worktrees.taskOfWorktree(project, real)) !== undefined) {
      return { kind: "task-worktree", folder: real };
    }
    return { kind: "elsewhere", folder: real };
  }

  /**
   * Frees `target` for a merge as the class says, under the repository's lock the caller holds;
   * why it can't, ending in `again`, or undefined once it is free.
   */
  async free(
    project: Project,
    target: string,
    variables: GitVariables,
    again: RetryWords,
  ): Promise<string | undefined> {
    const checkout = await this.of(project, target, variables);
    const refusal = targetCheckedOutRefusal(project, target, checkout, again);
    if (refusal !== undefined) return refusal;
    if (checkout.kind === "office-clone") await this.git.detachHead(checkout.folder, variables);
    return undefined;
  }
}

/**
 * Why a merge can't move `target` where it is checked out, and what to do, ending in `again`;
 * undefined when the merge may go: checked out nowhere, or in a clean clone of The Office's.
 */
export function targetCheckedOutRefusal(
  project: Project,
  target: string,
  checkout: TargetBranchCheckout,
  again: RetryWords,
): string | undefined {
  const changesFiles = "a merge into it would change files under that checkout";
  switch (checkout.kind) {
    case "none":
      return undefined;
    case "office-clone":
      return checkout.clean
        ? undefined
        : `${target} is checked out in ${project.name}'s own checkout (${checkout.folder}), which has changes nobody committed: ${changesFiles}. Commit or discard them there, then ${again}.`;
    case "own-checkout":
      return `${target} is checked out in ${project.name}'s own checkout (${checkout.folder}), which is outside The Office's folders: ${changesFiles}. Check out another branch there, then ${again}.`;
    case "task-worktree":
      return `${target} is checked out in a Task's worktree (${checkout.folder}): ${changesFiles}. Once that Task is Done or Dropped, ${again}.`;
    case "elsewhere":
      return `${target} is checked out in ${checkout.folder}: ${changesFiles}. Check out another branch there, then ${again}.`;
  }
}

function isInside(folder: string, path: string): boolean {
  const inner = relative(folder, path);
  return inner !== "" && inner.split(sep)[0] !== ".." && !isAbsolute(inner);
}

async function realPathOf(path: string): Promise<string> {
  return realpath(path).catch(() => resolve(path));
}
