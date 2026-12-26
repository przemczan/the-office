import {
  shelfToolColourSchema,
  shelfToolIconSchema,
  type RemovedShelfTool,
  type ShelfTool as ShelfToolResponse,
  type ShelfToolData,
  type ShelfToolSummary,
  type ShelfToolVersion,
  type ShelfToolWaitReason,
  type ShelfToolAskedAccess,
} from "@the-office/contracts";
import { authorWords } from "../../domain/author-words.js";
import { deletedForGoodAt, type DoneBy, type ShelfTool } from "../../domain/shelf-tool.js";
import { copyKeptUntil, type SavedData } from "../../domain/saved-data.js";
import { ACCESS_KEYS, type AskedAccess } from "../../domain/tool-access.js";
import type { WaitReason } from "../../domain/version-review.js";
import type { KeptVersion } from "../../ports/shelf-tool-repository.js";

function faceOf({ id, name, whatItDoes, icon, colour }: ShelfTool) {
  return {
    id,
    name,
    whatItDoes,
    icon: shelfToolIconSchema.parse(icon),
    colour: shelfToolColourSchema.parse(colour),
  };
}

export function toSummaryResponse(tool: ShelfTool): ShelfToolSummary {
  return {
    ...faceOf(tool),
    state: tool.switchedOff ? "switched-off" : "on",
    versionInUse: tool.versionInUse,
    waitingVersion: tool.waitingVersion,
  };
}

/** `chats` holds whose chat each Thread that is still there is in, by the Thread's id. */
export function toToolResponse(
  tool: ShelfTool,
  versions: readonly KeptVersion[],
  chats: ReadonlyMap<string, string>,
): ShelfToolResponse {
  const asked = versions.find(({ number }) => number === tool.versionInUse)?.declaration.access;
  return {
    ...toSummaryResponse(tool),
    switchedOff: tool.switchedOff && {
      by: authorWords(tool.switchedOff.by),
      at: tool.switchedOff.at.toISOString(),
    },
    access: askedOf(asked ?? {}).map((each) => ({
      ...each,
      setting: tool.access[each.key] ?? "off",
    })),
    projects: tool.projects && [...tool.projects],
    versions: versions.map((version) => toVersionResponse(version, chats)),
  };
}

function toVersionResponse(
  version: KeptVersion,
  chats: ReadonlyMap<string, string>,
): ShelfToolVersion {
  const { number, changed, filesChanged, author, madeAt, madeFrom, threadId, files, bytes } =
    version;
  const roleKey = threadId === null ? undefined : chats.get(threadId);
  return {
    number,
    changed,
    filesChanged,
    madeBy: authorWords(author),
    madeAt: madeAt.toISOString(),
    madeFrom,
    thread: threadId === null || roleKey === undefined ? null : { roleKey, threadId },
    files,
    bytes,
    dataFormat: version.declaration.dataFormat,
    asksFor: askedOf(version.declaration.access),
    waitsFor: version.waitsFor.map(toWaitReasonResponse),
  };
}

function askedOf(asked: AskedAccess): ShelfToolAskedAccess[] {
  return ACCESS_KEYS.flatMap((key) => {
    const reason = asked[key];
    return reason === undefined ? [] : [{ key, reason }];
  });
}

function toWaitReasonResponse(reason: WaitReason): ShelfToolWaitReason {
  switch (reason.kind) {
    case "maker-lacks":
      return { kind: reason.kind, lacks: [...reason.lacks] };
    case "older-data":
      return { kind: reason.kind, by: authorWords(reason.by) };
    case "made-from-waiting":
      return reason;
  }
}

export function toRemovedResponse(
  tool: ShelfTool & { readonly removed: DoneBy },
): RemovedShelfTool {
  return {
    ...faceOf(tool),
    removedBy: authorWords(tool.removed.by),
    removedAt: tool.removed.at.toISOString(),
    deletedForGoodAt: deletedForGoodAt(tool.removed.at).toISOString(),
  };
}

export function toDataResponse({ copies, changedAt, ...data }: SavedData): ShelfToolData {
  return {
    ...data,
    changedAt: changedAt?.toISOString() ?? null,
    copies: copies.map(({ takenAt, ...copy }) => ({
      ...copy,
      takenAt: takenAt.toISOString(),
      keptUntil: copyKeptUntil(takenAt).toISOString(),
    })),
  };
}
