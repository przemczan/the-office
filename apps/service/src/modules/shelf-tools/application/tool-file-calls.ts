import { Injectable } from "@nestjs/common";
import type { ShelfTool, UserMention } from "../domain/shelf-tool.js";
import { ToolCallRefused } from "../domain/tool-call.js";
import {
  changeMade,
  FILE_CALL_BYTES,
  type FileDeleted,
  type FileToOpen,
  type ToolFileEntry,
  type ToolFilesCall,
} from "../domain/tool-file.js";
import { ToolFileStore } from "../ports/tool-file-store.js";
import { FileChanges } from "./file-changes.js";
import { FolderWriteGate } from "./folder-write-gate.js";
import { ToolFolders } from "./tool-folders.js";

type CallOf<Name extends ToolFilesCall["call"]> = Extract<ToolFilesCall, { readonly call: Name }>;

/** What a tool does with the files in its own folder, once its access is checked (spec §2.19.1, "Files"). */
@Injectable()
export class ToolFileCalls {
  constructor(
    private readonly folders: ToolFolders,
    private readonly store: ToolFileStore,
    private readonly gate: FolderWriteGate,
    private readonly changes: FileChanges,
  ) {}

  async answer(
    tool: ShelfTool,
    { version, openedBy }: { readonly version: number; readonly openedBy: UserMention | null },
    call: ToolFilesCall,
  ): Promise<unknown> {
    const { folderId } = await this.folders.folderFor(tool);
    if (call.call === "files.list") return this.list(folderId, call);
    if (call.call === "files.read") return this.read(folderId, call);
    const answer = await this.gate.writing(tool.id, () => this.change(tool, folderId, call));
    const change = changeMade(call, answer);
    if (change) {
      if (openedBy) await this.changes.record({ toolId: tool.id, version, openedBy, change });
      this.folders.sizeChanged();
    }
    return answer;
  }

  /** The file at a path below the tool's folder, for the user to open. */
  async toOpen(tool: ShelfTool, path: string): Promise<FileToOpen> {
    const { folderId } = await this.folders.folderFor(tool);
    const entry = await this.store.entry(folderId, path);
    if (!entry) throw new ToolCallRefused("changed-since", `There is no file at ${path}.`);
    if (entry.kind === "folder") throw new ToolCallRefused("wrong-call", `${path} is a folder.`);
    const at = await this.store.locate(folderId);
    if (!at) throw new ToolCallRefused("files-gone", "This tool's folder is gone.");
    return { filesSpaceId: at.filesSpaceId, entryId: entry.entryId };
  }

  private async list(folderId: string, { folder, after }: CallOf<"files.list">): Promise<unknown> {
    const page = await this.store.list(folderId, folder, after);
    return page && { entries: page.entries.map(listed), next: page.next };
  }

  private read(folderId: string, { path, from, to }: CallOf<"files.read">): Promise<unknown> {
    if (to !== undefined && to < from) {
      throw new ToolCallRefused("wrong-call", "A range of a file ends before it starts.");
    }
    return this.store.read(folderId, path, { from, to });
  }

  private async change(
    { id, name }: ShelfTool,
    folderId: string,
    call: Exclude<ToolFilesCall, CallOf<"files.list"> | CallOf<"files.read">>,
  ): Promise<unknown> {
    const by = { kind: "tool", id, name } as const;
    switch (call.call) {
      case "files.write":
        refuseTooLong(call.content);
        return this.store.write(folderId, call.path, call.content, call.changeTag, by);
      case "files.make-folder":
        await this.store.makeFolder(folderId, call.path, by);
        return null;
      case "files.move":
        return this.store.move(folderId, call.path, call.toPath, call.changeTag, by);
      case "files.delete": {
        const wasThere = await this.store.delete(folderId, call.path, call.changeTag, by);
        return { wasThere } satisfies FileDeleted;
      }
    }
  }
}

function refuseTooLong(content: Uint8Array): void {
  if (content.length <= FILE_CALL_BYTES) return;
  throw new ToolCallRefused(
    "limit",
    `One call writes at most ${FILE_CALL_BYTES / 1024 / 1024} MB of a file.`,
  );
}

/** The entry without its id, which is no business of a tool's. */
function listed({ path, name, kind, size, changedAt, changeTag }: ToolFileEntry) {
  return { path, name, kind, size, changedAt: changedAt?.toISOString() ?? null, changeTag };
}
