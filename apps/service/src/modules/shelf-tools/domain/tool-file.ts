import type { FileCounts } from "./background-run.js";

/** How much of a file one call reads or writes (spec §2.19.1, "Powers' limits"). */
export const FILE_CALL_BYTES = 10 * 1024 * 1024;

/** A call of a tool on the files in its own folder, its paths below it (spec §2.19.1, "Files"). */
export type ToolFilesCall =
  | { readonly call: "files.list"; readonly folder: string; readonly after?: string | undefined }
  | {
      readonly call: "files.read";
      readonly path: string;
      readonly from: number;
      /** Exclusive; the file's end when left out. */
      readonly to?: number | undefined;
    }
  | {
      readonly call: "files.write";
      readonly path: string;
      readonly content: Uint8Array;
      /** What the tool read the file at; null for one it says isn't there yet. */
      readonly changeTag: string | null;
    }
  | { readonly call: "files.make-folder"; readonly path: string }
  | {
      readonly call: "files.move";
      readonly path: string;
      readonly toPath: string;
      readonly changeTag: string | null;
    }
  | { readonly call: "files.delete"; readonly path: string; readonly changeTag: string | null };

export function isFilesCall(call: { readonly call: string }): call is ToolFilesCall {
  return call.call.startsWith("files.");
}

/** Whether the call only reads, which Read only allows. */
export function isReadingFiles({ call }: ToolFilesCall): boolean {
  return call === "files.list" || call === "files.read";
}

/** What a delete answers The Office, never the tool: whether anything was there. */
export interface FileDeleted {
  readonly wasThere: boolean;
}

/** What a call that was done changed, as the record counts it; undefined when nothing. */
export function changeMade({ call }: ToolFilesCall, answer: unknown): keyof FileCounts | undefined {
  switch (call) {
    case "files.write":
      return "written";
    case "files.move":
      return "moved";
    case "files.delete":
      return (answer as FileDeleted).wasThere ? "deleted" : undefined;
    default:
      return undefined;
  }
}

/** A file or folder in a tool's folder, its path below it. */
export interface ToolFileEntry {
  readonly entryId: string;
  readonly path: string;
  readonly name: string;
  readonly kind: "file" | "folder";
  /** 0 for a folder. */
  readonly size: number;
  readonly changedAt: Date | null;
  /** Null for a folder. */
  readonly changeTag: string | null;
}

/** A file a tool opens for the user, as its Files space knows it. */
export interface FileToOpen {
  readonly filesSpaceId: string;
  readonly entryId: string;
}

/** Bytes of a file, with the whole file's size. */
export interface ToolFileRead {
  readonly bytes: Uint8Array;
  readonly size: number;
  readonly changeTag: string;
}
