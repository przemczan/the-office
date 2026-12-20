import type { Initiative, RefList, TaskSummary } from "@the-office/contracts";
import {
  BRANCH_PICKER_GROUPS,
  initiativeChoicesOf,
  taskChoicesOn,
  taskOfBranch,
} from "../../shell/branch-picker/branch-picker-words.ts";
import { tagLabel } from "./ci-run-words.ts";

/** What the Branch or tag select chose: its value in the select, and the ref the workflow runs on. */
export interface RefChoice {
  readonly value: string;
  readonly ref: string;
}

/** One choice as the select lists it. */
export interface RefOption extends RefChoice {
  readonly label: string;
  readonly group: string;
  /** The branch an Initiative or a Task means, shown under its name in monospace. */
  readonly branch?: string;
  /** The Task an `office/<task id>` branch is, shown under it and found by its title. */
  readonly taskTitle?: string;
  readonly isBaseBranch?: boolean;
}

/** The groups the select lists: the Branch picker's, then the tags. */
export const REF_GROUPS = { ...BRANCH_PICKER_GROUPS, tags: "Tags" } as const;

/**
 * The code host's branches and tags, grouped as the Branch picker groups a Project's branches
 * (screens/ci-runs.md "Start a workflow window"): the active Initiatives and the Tasks whose branch
 * the code host has, by name and title; the base branch first, then the other branches; then the
 * tags. The chosen ref, while the list lacks it, leads its group.
 */
export function refOptionsOf({
  refs,
  initiatives,
  tasks,
  projectId,
  chosen,
}: {
  readonly refs: RefList | undefined;
  readonly initiatives: readonly Initiative[] | undefined;
  readonly tasks: readonly TaskSummary[] | undefined;
  readonly projectId: string;
  readonly chosen: RefChoice | undefined;
}): RefOption[] {
  const onHost = new Set(refs?.branches ?? []);
  const baseBranch = refs?.baseBranch;
  const others = (refs?.branches ?? [])
    .filter((branch) => branch !== baseBranch)
    .toSorted((first, second) => first.localeCompare(second));
  const work: RefOption[] = [
    ...initiativeChoicesOf(initiatives, projectId)
      .filter(({ branch }) => onHost.has(branch))
      .map(({ initiativeId, name, branch }) => ({
        value: `initiative:${initiativeId}`,
        ref: branch,
        label: name,
        group: REF_GROUPS.initiatives,
        branch,
      })),
    ...taskChoicesOn(tasks, onHost, projectId).map(({ taskId, title, branch }) => ({
      value: `task:${taskId}`,
      ref: branch,
      label: title,
      group: REF_GROUPS.tasks,
      branch,
    })),
  ];
  const listed: RefOption[] = [
    ...(baseBranch === undefined
      ? []
      : [
          {
            ...branchChoice(baseBranch),
            label: baseBranch,
            group: REF_GROUPS.branches,
            isBaseBranch: true,
          },
        ]),
    ...others.map((branch) => {
      const taskTitle = taskOfBranch(branch, tasks, projectId)?.title;
      return {
        ...branchChoice(branch),
        label: branch,
        group: REF_GROUPS.branches,
        ...(taskTitle !== undefined && { taskTitle }),
      };
    }),
    ...(refs?.tags ?? [])
      .filter((tag) => !onHost.has(tag))
      .map((tag) => ({
        value: `tag:${tag}`,
        ref: tag,
        label: tagLabel(tag),
        group: REF_GROUPS.tags,
      })),
  ];
  const unlisted =
    chosen === undefined || [...work, ...listed].some(({ value }) => value === chosen.value)
      ? []
      : [{ ...chosen, label: chosen.ref, group: REF_GROUPS.branches }];
  return [...work, ...unlisted, ...listed];
}

/** A branch of the code host as a choice. */
export function branchChoice(branch: string): RefChoice {
  return { value: `branch:${branch}`, ref: branch };
}
