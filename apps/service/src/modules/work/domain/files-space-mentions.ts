import type { Author, Creator } from "./author.js";
import type { FilesSpaceAddress, MentioningRecordKind } from "./files-space-links.js";
import type { HandoverNote } from "./record-words.js";
import type { StateChangeCause } from "./state-change.js";

// The Mentions of Files space entries in Work's texts (spec §2.17, "Where files and folders are
// linked"): a Task's Description and Plan, an Idea's notes, an Initiative's outcome and a Handover
// note. Only the id-based address counts; a path written as text stays plain text. The same
// reading as the contracts' `filesSpaceEntryLinksIn`, which only adapters may import.

/** A text of a record that mentions files and folders, and the Stage run of a Handover note. */
export interface MentioningText {
  readonly kind: MentioningRecordKind;
  readonly recordId: string;
  /** A Handover note's Stage run; undefined for every other text. */
  readonly stageRunId?: string;
}

/** A file or folder a text mentions, with who wrote the text and when, as Linked from shows it. */
export interface WorkMention extends FilesSpaceAddress {
  readonly text: MentioningText;
  readonly mentionedBy: Creator;
  readonly mentionedAt: Date;
}

/** The files and folders a text links to by their address, each once, in the order first linked. */
export function filesSpaceMentionsIn(text: string): FilesSpaceAddress[] {
  const found = new Map<string, FilesSpaceAddress>();
  for (const [candidate] of text.matchAll(FILES_SPACE_LINK_CANDIDATE)) {
    const address = addressOf(candidate.replace(/[.,;:!?]+$/, ""));
    if (address && !found.has(address.entryId)) found.set(address.entryId, address);
  }
  return [...found.values()];
}

/**
 * What a write of the text changes in its kept Mentions: the entries it newly mentions, and the
 * kept ones it no longer does. An entry still mentioned keeps who mentioned it first, and when.
 */
export function mentionChanges(
  kept: readonly FilesSpaceAddress[],
  text: string,
): { readonly added: FilesSpaceAddress[]; readonly removed: FilesSpaceAddress[] } {
  const now = filesSpaceMentionsIn(text);
  const keptKeys = new Set(kept.map(addressKey));
  const nowKeys = new Set(now.map(addressKey));
  return {
    added: now.filter((address) => !keptKeys.has(addressKey(address))),
    removed: kept.filter((address) => !nowKeys.has(addressKey(address))),
  };
}

/**
 * The Mentions of a Task's Handover notes whose Stage runs are not recorded yet, each run's once
 * it ended, made by the person who wrote it, at its run's end.
 */
export function handoverNoteMentions(
  taskId: string,
  notes: readonly HandoverNote[],
  recordedStageRuns: ReadonlySet<string>,
): WorkMention[] {
  return notes.flatMap(({ stageRunId, roleKey, note, endedAt }) => {
    if (endedAt === undefined || recordedStageRuns.has(stageRunId)) return [];
    const text: MentioningText = { kind: "handover-note", recordId: taskId, stageRunId };
    return filesSpaceMentionsIn(note).map((address) => ({
      ...address,
      text,
      mentionedBy: { kind: "person", roleKey } as const,
      mentionedAt: endedAt,
    }));
  });
}

/** The Author behind a change's cause, for a text's Mentions; undefined for none such. */
export function authorOfCause(cause: StateChangeCause | undefined): Author | undefined {
  if (cause === undefined) return undefined;
  if (cause.kind === "user") {
    const proposedBy = "proposedBy" in cause ? cause.proposedBy : undefined;
    return { kind: "user", user: cause.user, ...(proposedBy === undefined ? {} : { proposedBy }) };
  }
  if (cause.kind === "person") {
    return {
      kind: "person",
      roleKey: cause.roleKey,
      ...(cause.askedBy === undefined ? {} : { askedBy: cause.askedBy }),
      ...(cause.allowedBy === undefined ? {} : { allowedBy: cause.allowedBy }),
    };
  }
  return undefined;
}

function addressKey({ filesSpaceId, entryId }: FilesSpaceAddress): string {
  return `${filesSpaceId}/${entryId}`;
}

function addressOf(href: string): FilesSpaceAddress | undefined {
  let url: URL;
  try {
    url = new URL(href, BASE);
  } catch {
    return undefined;
  }
  const match = FILES_SPACE_ENTRY_PATH.exec(url.pathname);
  if (match === null) return undefined;
  const [, filesSpaceId = "", , entryId = ""] = match;
  if (!UUID.test(filesSpaceId) || !UUID.test(entryId)) return undefined;
  return { filesSpaceId, entryId };
}

/** Resolves paths; a full URL keeps its own origin, which the records don't depend on. */
const BASE = "http://the-office.invalid";
const FILES_SPACE_ENTRY_PATH = /^\/files-spaces\/([^/]+)\/(files|folders)\/([^/]+)\/?$/;
/** A path or URL up to the next space, bracket or quote, where Markdown and prose end a link. */
const FILES_SPACE_LINK_CANDIDATE =
  /(?:https?:\/\/[^\s/()<>[\]"']+)?\/files-spaces\/[^\s()<>[\]"']*/g;
/** A UUID as the contracts' `z.uuid()` takes it. */
const UUID =
  /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/;
