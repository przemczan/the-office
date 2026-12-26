import {
  shelfToolColourSchema,
  shelfToolIconSchema,
  type ShelfToolFiles,
  type ShelfToolFilesTrouble,
  type ShelfToolFolder,
  type ShelfToolsFolder,
} from "@the-office/contracts";
import type {
  FilesTrouble,
  ShownFolder,
  ToolsFolderOverview,
} from "../../application/tool-folder-views.js";
import { FILES_ACCESS, FILES_SETTINGS } from "../../domain/tool-access.js";
import type { ShelfTool } from "../../domain/shelf-tool.js";
import type { FilesSpaceStanding } from "../../ports/tool-file-store.js";

export function toFilesResponse({
  folder,
  trouble,
}: {
  readonly folder: ShownFolder | null;
  readonly trouble: FilesTrouble | null;
}): ShelfToolFiles {
  return { folder: folder && toFolder(folder), trouble: trouble && toTrouble(trouble) };
}

export function toToolsFolderResponse(overview: ToolsFolderOverview): ShelfToolsFolder {
  const { place, tools, move, leftovers } = overview;
  return {
    folder: place && {
      filesSpaceId: place.filesSpaceId,
      filesSpaceName: place.space?.name ?? "",
      folderId: place.folderId,
      path: place.path,
      unreachable: unreachableOf(place.space),
      lastAnsweredAt: place.space?.lastAnsweredAt?.toISOString() ?? null,
    },
    tools: tools.map(({ tool, folder, trouble, move: part }) => ({
      toolId: tool.id,
      name: tool.name,
      icon: shelfToolIconSchema.parse(tool.icon),
      colour: shelfToolColourSchema.parse(tool.colour),
      removed: tool.removed !== null,
      setting: settingOf(tool),
      folder: toFolder(folder),
      trouble: trouble && toTrouble(trouble),
      move: part,
    })),
    move,
    leftovers: leftovers.map(({ id, toolName, filesSpaceId, filesSpaceName, path, error }) => ({
      id,
      toolName,
      filesSpaceId,
      filesSpaceName,
      path,
      error,
    })),
  };
}

function settingOf({ access }: ShelfTool): ShelfToolsFolder["tools"][number]["setting"] {
  return FILES_SETTINGS.find((setting) => setting === access[FILES_ACCESS]) ?? "off";
}

function toFolder({ asOf, ...folder }: ShownFolder): ShelfToolFolder {
  const { filesSpaceId, filesSpaceName, folderId, path, files, bytes, binBytes } = folder;
  return {
    filesSpaceId,
    filesSpaceName,
    folderId,
    path,
    files,
    bytes,
    binBytes,
    asOf: asOf?.toISOString() ?? null,
  };
}

function toTrouble(trouble: FilesTrouble): ShelfToolFilesTrouble {
  switch (trouble.kind) {
    case "not-set":
    case "gone":
    case "being-moved":
      return { kind: trouble.kind };
    case "being-copied":
    case "full":
      return { kind: trouble.kind, filesSpaceName: trouble.space.name };
    case "unreachable": {
      const { id, name, unreachable } = trouble.space;
      if (!unreachable) throw new Error(`${name} answers, so it is no trouble.`);
      return {
        kind: "unreachable",
        filesSpaceId: id,
        filesSpaceName: name,
        unreachable: { error: unreachable.error, since: unreachable.since.toISOString() },
      };
    }
  }
}

function unreachableOf(
  space: FilesSpaceStanding | undefined,
): NonNullable<ShelfToolsFolder["folder"]>["unreachable"] {
  const unreachable = space?.unreachable;
  return unreachable ? { error: unreachable.error, since: unreachable.since.toISOString() } : null;
}
