import type { Readable } from "node:stream";
import { Injectable } from "@nestjs/common";
import type { ListedEntry } from "../domain/files-space-entry.js";
import {
  linkStateName,
  notThereWords,
  type FilesSpaceAddress,
  type LinkState,
} from "../domain/files-space-link-state.js";
import type { EntryKind } from "../domain/files-space-records.js";
import { FilesSpaceNotFound, FilesSpaceRefused } from "../domain/files-space-refused.js";
import { StorageFailure } from "../domain/storage-failure.js";
import { RoleAuthorities, type ReadFilesSetting } from "../ports/role-authorities.js";
import { SessionPeople } from "../ports/session-people.js";
import { FilesSpaceFileReads } from "./files-space-file-reads.js";
import { FilesSpaceIndex } from "./files-space-index.js";
import { FilesSpaceLinkStates } from "./files-space-link-states.js";

// The shapes Work reads a Files space's files and folders in (its `FilesSpaceEntrySource`), Files'
// own copy: the two modules never import each other, and the composition root hands this source to
// Work, whose port type checks it.

/** A file or folder as a link shows it while it is there. */
export interface LinkedEntry extends FilesSpaceAddress {
  readonly name: string;
  readonly path: string;
  readonly kind: EntryKind;
  readonly size: number;
  readonly modifiedAt: Date | null;
  readonly changeTag: string | null;
  readonly mediaType: string | null;
  readonly text: boolean | null;
  readonly nameProblems: readonly string[];
  /** How many files and folders a folder holds; null for a file. */
  readonly itemCount: number | null;
}

/** What a link shows, its entry by its address. */
export type LinkedState =
  | Exclude<LinkState, { readonly state: "there" }>
  | { readonly state: "there"; readonly filesSpaceName: string; readonly entry: LinkedEntry };

/** A file there now as Attach a copy takes it (spec §2.1.2, "Attach a copy"). */
export interface FilesSpaceFileCopy {
  readonly name: string;
  readonly mediaType: string;
  /** In bytes, as its storage has it now. */
  readonly size: number;
  readonly origin: {
    readonly filesSpaceId: string;
    readonly filesSpaceName: string;
    readonly path: string;
  };
  /** The file's bytes, streamed from its storage. */
  open(): Promise<Readable>;
}

/**
 * A folder as an Agent reads it through a link or a Mention (spec §2.17, "Folder links"): its first
 * entries and how many more, when the session's Read files allows it; otherwise its name and why.
 */
export type FolderReading =
  | {
      readonly readable: true;
      readonly name: string;
      readonly path: string;
      readonly filesSpaceName: string;
      readonly entries: readonly {
        readonly entryId: string;
        readonly name: string;
        readonly kind: EntryKind;
        readonly size: number;
      }[];
      /** How many entries are left out past the limit. */
      readonly more: number;
    }
  | { readonly readable: false; readonly name: string | null; readonly why: string };

/**
 * The Files spaces' files and folders as other modules read them through a link (spec §2.17,
 * "Linking files and folders", "Agents and links"): each link's state now, a file's copy, and a
 * folder's listing one level deep for an Agent whose Read files is Allowed. Read files at Ask me or
 * Consult a person gives the name alone, as a reading through a link can't wait on approval: the
 * Agent lists the folder with `list_files_space_folder`, which asks.
 */
@Injectable()
export class FilesSpaceLinkSource {
  constructor(
    private readonly linkStates: FilesSpaceLinkStates,
    private readonly fileReads: FilesSpaceFileReads,
    private readonly index: FilesSpaceIndex,
    private readonly sessionPeople: SessionPeople,
    private readonly roleAuthorities: RoleAuthorities,
  ) {}

  /** Each address's state now, in the order asked. */
  async statesOf(addresses: readonly FilesSpaceAddress[]): Promise<readonly LinkedState[]> {
    return (await this.linkStates.of(addresses)).map(linkedState);
  }

  /** A file there now, to copy; throws, in words for the user, for a folder or one not there. */
  async copyOf(address: FilesSpaceAddress): Promise<FilesSpaceFileCopy> {
    const [link] = await this.linkStates.of([address]);
    if (link === undefined) throw new FilesSpaceRefused(["The file can't be attached as a copy."]);
    if (link.state !== "there") {
      throw new FilesSpaceRefused([
        `${linkStateName(link) ?? "The file"} can't be attached as a copy.`,
        notThereWords(link),
      ]);
    }
    const { entry } = link;
    if (entry.kind === "folder") {
      throw new FilesSpaceRefused([
        `${entry.name || link.filesSpaceName} is a folder: a folder can't be attached as a copy, only linked.`,
      ]);
    }
    const file = await this.fileReads.fileToRead(entry.filesSpaceId, { entryId: entry.id });
    return {
      name: file.entry.name,
      mediaType: file.mediaType,
      size: file.size,
      origin: {
        filesSpaceId: entry.filesSpaceId,
        filesSpaceName: file.filesSpaceName,
        path: file.entry.path,
      },
      open: () => file.open(),
    };
  }

  /** A folder's first `limit` entries for an Agent's session, ruled by its Read files. */
  async readFolder(
    sessionId: string,
    address: FilesSpaceAddress,
    limit: number,
  ): Promise<FolderReading> {
    return this.readFolderAs(await this.sessionPeople.personInSession(sessionId), address, limit);
  }

  /**
   * A folder's first `limit` entries for the person in a Role, ruled by their Read files: for a
   * Thread whose session hasn't started yet. An unknown person reads none.
   */
  async readFolderAs(
    roleKey: string | undefined,
    address: FilesSpaceAddress,
    limit: number,
  ): Promise<FolderReading> {
    const [link] = await this.linkStates.of([address]);
    if (link === undefined) return { readable: false, name: null, why: "It isn't known." };
    if (link.state !== "there") {
      return { readable: false, name: linkStateName(link), why: notThereWords(link) };
    }
    const { entry, filesSpaceName } = link;
    const name = entry.path === "" ? filesSpaceName : entry.name;
    if (entry.kind !== "folder") {
      return {
        readable: false,
        name,
        why: "It is a file, not a folder: read it with read_files_space_file.",
      };
    }
    const refused = await this.readFilesRefusal(roleKey);
    if (refused !== undefined) return { readable: false, name, why: refused };
    try {
      const page = await this.index.folderPage(entry.filesSpaceId, entry.id, undefined, limit);
      const shown = page.entries.slice(0, limit);
      return {
        readable: true,
        name,
        path: page.folder.path,
        filesSpaceName,
        entries: shown.map(({ id, name: each, kind, size }) => ({
          entryId: id,
          name: each,
          kind,
          size,
        })),
        more: Math.max(0, (page.folder.itemCount ?? shown.length) - shown.length),
      };
    } catch (error) {
      if (
        error instanceof StorageFailure ||
        error instanceof FilesSpaceNotFound ||
        error instanceof FilesSpaceRefused
      ) {
        return { readable: false, name, why: error.message };
      }
      throw error;
    }
  }

  /** Why the person may not read a folder through a link now; undefined when they may. */
  private async readFilesRefusal(roleKey: string | undefined): Promise<string | undefined> {
    if (roleKey === undefined) return "The Office doesn't know whose session this is.";
    const role = await this.roleAuthorities.find(roleKey);
    if (role === undefined) return "Nobody fills your Role now.";
    return readFilesWords(role.authority.readFiles);
  }
}

/**
 * Why Read files keeps a folder's listing from an Agent reading it through a link, or undefined
 * when it is Allowed. A Files space is never the person's own work, so a row with values on own
 * work and others' reads others'.
 */
export function readFilesWords(setting: ReadFilesSetting): string | undefined {
  const value = setting.others ?? setting.elsewhere ?? setting;
  switch (value.kind) {
    case "allowed":
      return undefined;
    case "never":
      return "Read files is Never on your Role card, so you can't read it.";
    default:
      return "Read files asks for approval on your Role card: list it with list_files_space_folder, which asks.";
  }
}

function linkedState(link: LinkState): LinkedState {
  return link.state === "there" ? { ...link, entry: linkedEntry(link.entry) } : link;
}

function linkedEntry(entry: ListedEntry): LinkedEntry {
  return {
    filesSpaceId: entry.filesSpaceId,
    entryId: entry.id,
    name: entry.name,
    path: entry.path,
    kind: entry.kind,
    size: entry.size,
    modifiedAt: entry.modifiedAt,
    changeTag: entry.changeTag,
    mediaType: entry.mediaType,
    text: entry.text,
    nameProblems: entry.nameProblems,
    itemCount: entry.itemCount,
  };
}
