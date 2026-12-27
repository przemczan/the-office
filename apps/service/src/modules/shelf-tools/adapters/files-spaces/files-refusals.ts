import {
  FilesSpaceBeingCopied,
  FilesSpaceChangedSinceRead,
  FilesSpaceFileInTheWay,
  FilesSpaceFileTooLarge,
  FilesSpaceFull,
  FilesSpaceNameTaken,
  FilesSpaceNotFound,
  FilesSpaceRefused,
  FilesSpaceStorageFailure,
  KeptFolderGone,
  KeptPathRefused,
  KeptReadTooLong,
} from "../../../files/index.js";
import { ShelfToolRefused } from "../../domain/shelf-tool-refused.js";
import { ToolCallRefused } from "../../domain/tool-call.js";
import { FILE_CALL_BYTES } from "../../domain/tool-file.js";

/** The paths a call names, below the tool's folder. */
export interface CalledPaths {
  readonly path: string;
  readonly toPath?: string;
}

/** Does `work` for a tool's call, what the Files spaces refuse said as `ToolCallRefused`. */
export async function forTool<Result>(
  work: () => Promise<Result>,
  paths: CalledPaths = { path: "" },
): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    throw toolsRefusal(error, paths) ?? error;
  }
}

/** Does `work` for a user's own act, what the Files spaces refuse said with their reasons. */
export async function forUser<Result>(work: () => Promise<Result>): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    const reasons = reasonsOf(error);
    throw reasons ? new ShelfToolRefused(reasons) : error;
  }
}

/** Why the Files spaces refused, in their words; undefined for an error that is no refusal. */
export function reasonsOf(error: unknown): readonly string[] | undefined {
  if (error instanceof FilesSpaceRefused) return error.reasons;
  return error instanceof FilesSpaceNotFound ||
    error instanceof FilesSpaceStorageFailure ||
    error instanceof KeptFolderGone
    ? [error.message]
    : undefined;
}

/** A Files space's own words name whole paths and Projects, which a tool is never told. */
function toolsRefusal(
  error: unknown,
  { path, toPath = path }: CalledPaths,
): ToolCallRefused | undefined {
  if (error instanceof KeptFolderGone) {
    return new ToolCallRefused("files-gone", "This tool's folder is gone.");
  }
  if (error instanceof FilesSpaceStorageFailure) return storagesRefusal(error);
  if (error instanceof FilesSpaceFull) {
    return new ToolCallRefused("files-full", `${error.filesSpaceName} is full.`);
  }
  if (error instanceof FilesSpaceBeingCopied) {
    return new ToolCallRefused(
      "files-read-only",
      `${error.filesSpaceName} is being copied to its new storage, so nothing can be written now.`,
    );
  }
  if (error instanceof FilesSpaceNameTaken) {
    return new ToolCallRefused("changed-since", `Something is already at ${toPath}.`);
  }
  if (error instanceof FilesSpaceChangedSinceRead || error instanceof FilesSpaceNotFound) {
    return new ToolCallRefused("changed-since", `${path} changed since it was read.`);
  }
  if (error instanceof KeptReadTooLong) {
    return new ToolCallRefused(
      "limit",
      `One call reads at most ${FILE_CALL_BYTES / 1024 / 1024} MB. Read a larger file in ranges.`,
    );
  }
  if (error instanceof FilesSpaceFileTooLarge) {
    return new ToolCallRefused("limit", `${path} is over the Upload size limit.`);
  }
  if (error instanceof FilesSpaceFileInTheWay) {
    return new ToolCallRefused("wrong-call", `A file is where ${toPath} needs a folder.`);
  }
  if (error instanceof KeptPathRefused) {
    return new ToolCallRefused("wrong-call", error.reasons.join(" "));
  }
  if (error instanceof FilesSpaceRefused) {
    return new ToolCallRefused("wrong-call", "The Files space refused it.");
  }
  return undefined;
}

function storagesRefusal(failure: FilesSpaceStorageFailure): ToolCallRefused {
  const { filesSpaceName } = failure;
  if (failure.marksUnreachable) {
    return new ToolCallRefused("files-unreachable", `${filesSpaceName} can't be reached.`);
  }
  if (failure.kind === "full") {
    return new ToolCallRefused("files-full", `${filesSpaceName} is full.`);
  }
  return new ToolCallRefused("no-answer", `${filesSpaceName}'s storage refused it.`);
}
