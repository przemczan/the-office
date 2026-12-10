import { estimatedTokens, type Brief } from "./brief.js";
import { READ_FILES_TOOL_NAMES } from "./files-space-tool-names.js";
import type { MessageDraft } from "./message.js";
import { userWords, type UserRef } from "./user.js";

/** A Files space's entry is a file or a folder (spec §2.17, "The index"). */
export type FilesSpaceEntryKind = "file" | "folder";

/** A file or folder of a Files space by its address: the Files space's id and the entry's. */
export interface FilesSpaceEntryAddress {
  readonly filesSpaceId: string;
  readonly entryId: string;
}

/**
 * A file or folder a message or a Decision's context mentions by its link (spec §2.4.4,
 * "Mentioning a file or folder"); `kind` as its link names it, undefined when only its address is
 * known, as for a Decision's context read back.
 */
export interface FilesSpaceMention extends FilesSpaceEntryAddress {
  readonly kind?: FilesSpaceEntryKind;
}

/**
 * What a mentioned file or folder shows now (spec §2.17, "What a link shows"), as Files answers it.
 * `name` on Deleted and Gone is the last one The Office knew, null when it knows none.
 */
export type MentionedEntryState =
  | {
      readonly state: "there";
      readonly filesSpaceName: string;
      readonly kind: FilesSpaceEntryKind;
      readonly name: string;
      /** From the Files space's root, `/`-separated; empty for the root folder. */
      readonly path: string;
    }
  | {
      readonly state: "in-bin";
      readonly filesSpaceName: string;
      readonly kind: FilesSpaceEntryKind;
      readonly name: string;
      readonly wasAt: string;
      readonly deleteForGoodAt: Date;
    }
  | { readonly state: "deleted"; readonly name: string | null }
  | { readonly state: "gone"; readonly name: string | null }
  | { readonly state: "files-space-removed" }
  | { readonly state: "unreachable"; readonly filesSpaceName: string; readonly error: string };

/** One entry of a mentioned folder's listing. */
export interface MentionedFolderEntry {
  readonly entryId: string;
  readonly name: string;
  readonly kind: FilesSpaceEntryKind;
  /** In bytes; 0 for a folder. */
  readonly size: number;
}

/** A mentioned folder's listing one level deep (spec §2.17, "Folder links"), or why it can't be read. */
export type MentionedFolderReading =
  | {
      readonly readable: true;
      readonly name: string;
      readonly path: string;
      readonly filesSpaceName: string;
      /** At most the listing's limit, folders first. */
      readonly entries: readonly MentionedFolderEntry[];
      /** How many more the folder holds past `entries`. */
      readonly more: number;
    }
  | { readonly readable: false; readonly name: string | null; readonly why: string };

/** The entries of a folder link an Agent reads; fixed (spec §2.17, "Folder link listing"). */
export const FOLDER_LINK_LISTING = 50;

/**
 * A mentioned file or folder as the session reads it: its state now, undefined when nothing can
 * resolve it (Files isn't registered), and a folder's listing.
 */
export interface MentionedFilesSpaceEntry {
  readonly mention: FilesSpaceMention;
  readonly state: MentionedEntryState | undefined;
  readonly folder?: MentionedFolderReading;
}

/** The text of a logged message whose links are Mentions, of any kind; undefined for one with none. */
export function mentioningTextOf(message: MessageDraft): string | undefined {
  return "text" in message && typeof message.text === "string" ? message.text : undefined;
}

/** The mentions of `mentions` and of `more` together, each address once, in the order first given. */
export function eachMentionOnce(
  mentions: readonly FilesSpaceMention[],
  more: readonly FilesSpaceMention[] = [],
): FilesSpaceMention[] {
  const found = new Map<string, FilesSpaceMention>();
  for (const mention of [...mentions, ...more]) {
    const key = `${mention.filesSpaceId}/${mention.entryId}`;
    if (!found.has(key)) found.set(key, mention);
  }
  return [...found.values()];
}

/**
 * The Brief of a session that starts on the user's message, with the files and folders it
 * mentions, read now.
 */
export function briefWithMentionedFilesSpaceEntries(
  brief: Brief,
  entries: readonly MentionedFilesSpaceEntry[],
): Brief {
  if (entries.length === 0) return brief;
  const text = withMentionedFilesSpaceEntries(brief.text, entries);
  return { text, tokens: estimatedTokens(text) };
}

const [LIST_FOLDER_TOOL, READ_FILE_TOOL, , LIST_BIN_TOOL] = READ_FILES_TOOL_NAMES;

/**
 * What a session is given beside the message for the files and folders it mentions (spec §2.17,
 * "Agents and links"): a line for each, with its name, kind, Files space, path and ids and how to
 * read it, a folder's listing one level deep up to `FOLDER_LINK_LISTING`.
 */
export function withMentionedFilesSpaceEntries(
  said: string,
  entries: readonly MentionedFilesSpaceEntry[],
): string {
  if (entries.length === 0) return said;
  const lines = [
    `Read a file with ${READ_FILE_TOOL} and list a folder with ${LIST_FOLDER_TOOL}, by the ids below, as your Authority allows.`,
    "",
    ...entries.flatMap(entryLines),
  ];
  return `${said}\n\n## Files and folders mentioned\n\n${lines.join("\n")}`;
}

function entryLines({ mention, state, folder }: MentionedFilesSpaceEntry): string[] {
  const ids = `filesSpaceId ${mention.filesSpaceId}, entryId ${mention.entryId}`;
  const kind = state && "kind" in state ? state.kind : mention.kind;
  const what = kind ?? "file or folder";
  if (!state) return [`- A ${what} (${ids}): The Office can't resolve its name now.`];
  switch (state.state) {
    case "there": {
      const where = `${named(state.kind, state.name, state.path)} in the Files space ${state.filesSpaceName}, ${atPath(state.path)} (${ids})`;
      if (state.kind === "file") return [`- ${where}: read it with ${READ_FILE_TOOL}.`];
      if (!folder) return [`- ${where}: list it with ${LIST_FOLDER_TOOL}.`];
      if (!folder.readable) return [`- ${where}: it can't be read: ${folder.why}`];
      return [`- ${where}: list it with ${LIST_FOLDER_TOOL}. ${holding(folder)}`];
    }
    case "in-bin":
      return [
        `- ${named(state.kind, state.name, state.wasAt)} (${ids}) is in the bin of the Files space ${state.filesSpaceName}, taken from ${state.wasAt}, until it is deleted for good on ${state.deleteForGoodAt.toISOString().slice(0, 10)}; find it with ${LIST_BIN_TOOL}.`,
      ];
    case "deleted":
      return [`- ${lastNamed(what, state.name)} (${ids}) was deleted for good.`];
    case "gone":
      return [
        `- ${lastNamed(what, state.name)} (${ids}) is gone: moved or deleted outside The Office.`,
      ];
    case "files-space-removed":
      return [`- A ${what} (${ids}) was in a Files space that was removed.`];
    case "unreachable":
      return [
        `- A ${what} (${ids}) of the Files space ${state.filesSpaceName}, which can't be reached now: ${state.error}`,
      ];
  }
}

function holding(folder: Extract<MentionedFolderReading, { readable: true }>): string {
  if (folder.entries.length === 0 && folder.more === 0) return "It holds nothing.";
  return [
    "It holds:",
    ...folder.entries.map(({ entryId, name, kind, size }) =>
      kind === "file"
        ? `  - ${name}: file, ${size} bytes (entryId ${entryId})`
        : `  - ${name}: folder (entryId ${entryId})`,
    ),
    ...(folder.more > 0 ? [`  - and ${folder.more} more`] : []),
  ].join("\n");
}

function named(kind: FilesSpaceEntryKind, name: string, path: string): string {
  return path === "" && kind === "folder" ? "The root folder" : `The ${kind} "${name}"`;
}

function atPath(path: string): string {
  return path === "" ? "at its root" : `at ${path}`;
}

function lastNamed(what: string, name: string | null): string {
  return name === null ? `A ${what} whose name The Office doesn't know` : `The ${what} "${name}"`;
}

/** Who wrote the text that mentions a file or folder. */
export type MentionAuthor =
  | { readonly kind: "user"; readonly user: UserRef | null }
  | { readonly kind: "person"; readonly roleKey: string }
  | { readonly kind: "office" };

/** Who wrote a logged message: the user, the person in a Role, or The Office. */
export function mentionAuthorOf(message: MessageDraft): MentionAuthor {
  if (message.kind === "user") return { kind: "user", user: message.writtenBy };
  if ("roleKey" in message && typeof message.roleKey === "string") {
    return { kind: "person", roleKey: message.roleKey };
  }
  return { kind: "office" };
}

/** Who linked it, as a record's History words them: "the user Ann Lee", "the person in the Role developer". */
export function mentionAuthorWords(author: MentionAuthor): string {
  switch (author.kind) {
    case "user":
      return userWords(author.user);
    case "person":
      return `the person in the Role ${author.roleKey}`;
    case "office":
      return "The Office";
  }
}

/** One Mention of an entry in a Thread: in a message, or in a Decision's context. */
export interface ThreadMentionRecord {
  readonly entryId: string;
  readonly threadId: string;
  /** Null while the Thread has none. */
  readonly threadTitle: string | null;
  readonly author: MentionAuthor;
  readonly at: Date;
}

/** A Thread linking a file or folder by Mention, as its page's Linked from lists it. */
export interface ThreadLinkPlace {
  readonly kind: "thread";
  readonly id: string;
  readonly title: string;
  readonly as: "mention";
  readonly by: string;
  readonly at: Date;
}

/** A Thread with no title yet, as the UI names it. */
export const UNTITLED_THREAD = "A Thread";

/**
 * The Threads that mention an entry, each once, by its first Mention (who linked it and when), the
 * newest first.
 */
export function threadLinkPlaces(records: readonly ThreadMentionRecord[]): ThreadLinkPlace[] {
  const first = new Map<string, ThreadMentionRecord>();
  for (const record of records) {
    const known = first.get(record.threadId);
    if (!known || record.at < known.at) first.set(record.threadId, record);
  }
  return [...first.values()]
    .map(({ threadId, threadTitle, author, at }) => ({
      kind: "thread" as const,
      id: threadId,
      title: threadTitle ?? UNTITLED_THREAD,
      as: "mention" as const,
      by: mentionAuthorWords(author),
      at,
    }))
    .toSorted(
      (one, other) => other.at.getTime() - one.at.getTime() || one.id.localeCompare(other.id),
    );
}
