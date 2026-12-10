import type { AuthorityGroup } from "../../people/index.domain.js";

/**
 * The Files space's Office tools (spec 2.17 › The Files space's Office tools), by name. Files
 * registers them; Conversations only names them, so it never imports Files nor the contracts. The
 * contracts' `FILES_SPACE_TOOL_NAMES` and `FILES_SPACE_OFFICE_ACTIONS` name the same tools, and a
 * test keeps them alike.
 */

/** The Core tool that lists the Files spaces, offered while the person's Read files isn't Never. */
export const LIST_FILES_SPACES_TOOL = "list_files_spaces";

/** The tool that copies a Files space's file or folder into the Task's worktree (Read files). */
export const COPY_TO_WORKTREE_TOOL = "copy_to_worktree";

/** The tool that saves a file or folder of the Task's worktree into a Files space (Write files). */
export const SAVE_TO_FILES_SPACE_TOOL = "save_to_files_space";

/** The hand-written tools of Read files, beside `copy_to_worktree`. */
export const READ_FILES_TOOL_NAMES = [
  "list_files_space_folder",
  "read_files_space_file",
  "search_files_spaces",
  "list_files_space_bin",
] as const;

/** The Office actions of the Files space area: Read files' Rescan and Write files' writes. */
export const FILES_SPACE_ACTION_TOOL_NAMES = [
  "rescan_files_space",
  "make_files_space_folder",
  "write_files_space_file",
  "move_in_files_space",
  "copy_in_files_space",
  "delete_in_files_space",
  "restore_from_bin",
  "rename_files_space",
  "save_attachment_to_files_space",
] as const;

/**
 * The Authority group of each Files space tool (spec 6 › The Files space by Agents), and the one
 * that leaves `list_files_spaces` out, so a Stage's list is narrowed by them even before Files
 * registers its tools.
 */
export const FILES_SPACE_TOOL_GROUPS: Readonly<Record<string, AuthorityGroup>> = {
  [LIST_FILES_SPACES_TOOL]: "readFiles",
  ...Object.fromEntries(READ_FILES_TOOL_NAMES.map((name) => [name, "readFiles"])),
  [COPY_TO_WORKTREE_TOOL]: "readFiles",
  [SAVE_TO_FILES_SPACE_TOOL]: "writeFiles",
  rescan_files_space: "readFiles",
  ...Object.fromEntries(
    FILES_SPACE_ACTION_TOOL_NAMES.filter((name) => name !== "rescan_files_space").map((name) => [
      name,
      "writeFiles",
    ]),
  ),
};

/**
 * The Read files and Write files tools an Agent Stage's list holds (spec 2.3.1 › An Agent Stage's
 * Office tools), each offered only where its person's Authority isn't Never; `list_files_spaces` is
 * in the reading tools every list starts from.
 */
export const FILES_SPACE_STAGE_TOOLS: readonly string[] = [
  ...READ_FILES_TOOL_NAMES,
  COPY_TO_WORKTREE_TOOL,
  SAVE_TO_FILES_SPACE_TOOL,
  ...FILES_SPACE_ACTION_TOOL_NAMES,
];

/**
 * `tools` without the worktree tools a session can't use (spec 2.17 › Threads that write): both
 * where it has no Task's worktree, and `copy_to_worktree` where its permission profile doesn't
 * edit, as a copy writes a worktree file.
 */
export function withWorktreeTools(
  tools: readonly string[],
  { taskWorktree, edits }: { readonly taskWorktree: boolean; readonly edits: boolean },
): string[] {
  return tools.filter((name) => {
    if (name === SAVE_TO_FILES_SPACE_TOOL) return taskWorktree;
    if (name === COPY_TO_WORKTREE_TOOL) return taskWorktree && edits;
    return true;
  });
}
