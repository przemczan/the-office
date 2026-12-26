import type { ShelfToolFilesTrouble, ShelfToolsFolder } from "@the-office/contracts";
import { sizeWords } from "../../../shell/files-spaces/files-space-words.ts";
import { pickerFolderPathWords } from "../../../shell/files-space-picker/files-space-picker-words.ts";
import { clockOf, dayAndClockOf, sameDay } from "../../../shell/time.ts";

// Settings › Tool shelf's words (spec screens/settings.md, "Tool shelf").

export type ToolWithFolder = ShelfToolsFolder["tools"][number];
export type ToolsFolderSet = NonNullable<ShelfToolsFolder["folder"]>;
type Leftover = ShelfToolsFolder["leftovers"][number];

export const TOOLS_FOLDER = "The tools' folder";
export const TOOLS_FOLDER_NOTE =
  "Each tool you allow Files gets a folder of its own in it, and reaches nothing else.";
export const NO_TOOLS_FOLDER = "No folder is chosen, so no tool keeps files.";
export const CHOOSE_A_FOLDER = "Choose a folder";
export const CHOOSE_ANOTHER = "Choose another";
export const TRY_AGAIN = "Try again";
export const UNREACHABLE_NOTE =
  "Tools can't read or write their files until it answers. The rest of each tool works.";
export const TOOLS_FOLDER_GONE = "The tools' folder is gone";
export const TOOLS_FOLDER_GONE_NOTE =
  "It was deleted outside The Office. Bring it back there, or choose another folder.";

export const TOOL_FOLDERS = "Tools' folders";
export const NO_TOOL_FOLDER = "No tool keeps files yet.";
export const REMOVED = "Removed";
export const SETTING_WORDS: Readonly<Record<ToolWithFolder["setting"], string>> = {
  off: "Files are off",
  "read-only": "Read only",
  "read-and-write": "Read and write",
};

export const NOTHING_CHANGED = "Nothing was changed";
export const MOVE_PROGRESS = "Move progress";
export const CANCEL = "Cancel";
export const CANCEL_NOTE = "The rest stay where they are and go on working.";
export const MOVE_THE_REST = "Move the rest";
export const LEFTOVERS = "Left to remove";
export const LEFTOVERS_NOTE =
  "A folder that couldn't be moved left these copies at the new place, and they couldn't be removed.";

export function toolsFolderSetToast(filesSpaceName: string, path: string): string {
  return `${pickerFolderPathWords(filesSpaceName, path)} is the tools' folder.`;
}

export function cantBeReachedWords(filesSpaceName: string): string {
  return `${filesSpaceName} can't be reached`;
}

export function alreadyToolsFolderWords(filesSpaceName: string, path: string): string {
  return `${pickerFolderPathWords(filesSpaceName, path)} is the tools' folder already.`;
}

export function rootFolderWords(filesSpaceName: string): string {
  return `The tools' folder is a folder in ${filesSpaceName}, never its root folder.`;
}

/** Why a tool's own folder, or one in it, can't hold them all. */
export function insideToolFolderWords(folderName: string, toolName: string): string {
  return `${folderName} is in the folder of ${toolName}. Choose one outside the tools' own.`;
}

/** "5 · 212 MB", "5 · 212 MB at 14:02" while the storage doesn't answer. */
export function sumWords(
  tools: readonly ToolWithFolder[],
  folder: ShelfToolsFolder["folder"],
  now: Date = new Date(),
): string {
  const sum = `${tools.length} · ${sizeWords(heldBy(tools))}`;
  const at = folder?.unreachable ? folder.lastAnsweredAt : null;
  if (at === null) return sum;
  return `${sum} at ${sameDay(at, now) ? clockOf(at) : dayAndClockOf(at, now)}`;
}

function heldBy(tools: readonly ToolWithFolder[]): number {
  return tools.reduce((sum, { folder }) => sum + folder.bytes, 0);
}

/** What is wrong with a tool's folder; a removed tool has no Data tab to make a new one on. */
export function troubleWords(trouble: ShelfToolFilesTrouble, removed: boolean): string {
  switch (trouble.kind) {
    case "not-set":
      return NO_TOOLS_FOLDER;
    case "unreachable":
      return `${cantBeReachedWords(trouble.filesSpaceName)}: ${trouble.unreachable.error}`;
    case "gone":
      return removed
        ? "Its folder is gone."
        : "Its folder is gone. Make a new one on the tool's Data tab.";
    case "being-moved":
      return "Its folder is being moved, so it can read its files but not write.";
    case "being-copied":
      return `${trouble.filesSpaceName} is being copied, so it can read its files but not write.`;
    case "full":
      return `${trouble.filesSpaceName} is full.`;
  }
}

// Moving the tools' folders.

/** The tools whose folders a move takes along: one that is gone is left out. */
export function movableOf(tools: readonly ToolWithFolder[]): ToolWithFolder[] {
  return tools.filter(({ trouble }) => trouble?.kind !== "gone");
}

export function moveTitle(count: number): string {
  return count === 1 ? "Move 1 tool's folder?" : `Move ${count} tools' folders?`;
}

export function moveThemWords(count: number): string {
  return count === 1 ? "Move it" : "Move them";
}

/** How much moves, from where to where; those an earlier move left behind come from where they are. */
export function moveWords(
  tools: readonly ToolWithFolder[],
  from: ShelfToolsFolder["folder"],
  to: string,
): string {
  const together =
    from !== null &&
    from.path !== null &&
    tools.every(({ folder }) => isIn(folder, from.filesSpaceId, from.path ?? ""));
  const start = together
    ? pickerFolderPathWords(from.filesSpaceName, from.path ?? "")
    : tools.length === 1
      ? "where it is"
      : "where they are";
  const oneByOne = tools.length === 1 ? "" : ", one tool after another";
  const held = heldBy(tools);
  const moves = held < 1000 && held !== 1 ? "move" : "moves";
  return `${sizeWords(held)} ${moves} from ${start} to ${to}${oneByOne}. While its folder is moved a tool can read its files but not write.`;
}

function isIn(folder: ToolWithFolder["folder"], filesSpaceId: string, path: string): boolean {
  return (
    folder.filesSpaceId === filesSpaceId &&
    folder.path !== null &&
    (path === "" || folder.path.startsWith(`${path}/`))
  );
}

export function movingTitle({ moved, total }: NonNullable<ShelfToolsFolder["move"]>): string {
  return `Moving the tools' folders: ${moved} of ${total}`;
}

export function movingNowWords(toolName: string | undefined): string {
  const words = "While its folder is moved a tool can read its files but not write.";
  return toolName === undefined ? words : `Now ${toolName}. ${words}`;
}

export function movedTitle({ moved, total }: NonNullable<ShelfToolsFolder["move"]>): string {
  return `${moved} of ${total} ${total === 1 ? "tool's folder" : "tools' folders"} moved`;
}

export function stayedWords(count: number): string {
  return count === 1
    ? "1 stays where it was, and goes on working there."
    : `${count} stay where they were, and go on working there.`;
}

export function goneWords(toolNames: readonly string[]): string {
  return toolNames.length === 1
    ? `The folder of ${toolNames[0]} is gone, so it was left out.`
    : `The folders of ${toolNames.join(", ")} are gone, so they were left out.`;
}

export function leftoverTitle({ toolName }: Leftover): string {
  return `The copy of ${toolName}'s folder wasn't removed`;
}
