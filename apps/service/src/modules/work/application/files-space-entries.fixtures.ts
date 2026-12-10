import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { mediaTypeOf } from "../domain/attachment.js";
import type { FilesSpaceAddress, FilesSpaceLinkState } from "../domain/files-space-links.js";
import type {
  FilesSpaceEntrySource,
  FilesSpaceFileCopy,
  FolderReading,
} from "../ports/files-space-entries.js";

interface FolderChild {
  readonly entryId: string;
  readonly name: string;
  readonly kind: "file" | "folder";
  readonly size: number;
}

/**
 * One Files space, "Specs", as Files would answer Work: files and folders made by the test, each
 * "there" until the test changes its state. Registered on `FilesSpaceEntries` by the test.
 */
export class FilesSpaceEntriesForTests implements FilesSpaceEntrySource {
  readonly filesSpaceId = randomUUID();
  readonly filesSpaceName = "Specs";
  /** The addresses of each `statesOf` call, in order. */
  readonly statesAsked: (readonly FilesSpaceAddress[])[] = [];
  /** The entries whose bytes were opened. */
  readonly opened: string[] = [];
  /** Sessions whose Read files lets them read no folder. */
  readonly refusedSessions = new Set<string>();
  /** Entries whose bytes fail to open. */
  readonly failingOpens = new Set<string>();
  private readonly states = new Map<string, FilesSpaceLinkState>();
  private readonly contents = new Map<string, Uint8Array>();
  private readonly children = new Map<string, readonly FolderChild[]>();

  file(name: string, content: string | Uint8Array, path = name): FilesSpaceAddress {
    const bytes = typeof content === "string" ? new TextEncoder().encode(content) : content;
    const address = { filesSpaceId: this.filesSpaceId, entryId: randomUUID() };
    this.contents.set(address.entryId, bytes);
    this.setState(address, this.there(address, { name, path, kind: "file", size: bytes.length }));
    return address;
  }

  /** A folder holding `childCount` files, "file-1.txt" onwards. */
  folder(name: string, childCount = 0, path = name): FilesSpaceAddress {
    const address = { filesSpaceId: this.filesSpaceId, entryId: randomUUID() };
    this.children.set(
      address.entryId,
      Array.from({ length: childCount }, (_, index) => ({
        entryId: randomUUID(),
        name: `file-${index + 1}.txt`,
        kind: "file" as const,
        size: 10,
      })),
    );
    this.setState(address, this.there(address, { name, path, kind: "folder", size: 0 }));
    return address;
  }

  setState({ entryId }: FilesSpaceAddress, state: FilesSpaceLinkState): void {
    this.states.set(entryId, state);
  }

  /** Changes the size the index knows for a file there. */
  setSize(address: FilesSpaceAddress, size: number): void {
    const state = this.stateOf(address);
    if (state.state !== "there") throw new Error("Only a file there has a size.");
    this.setState(address, { ...state, entry: { ...state.entry, size } });
  }

  async statesOf(addresses: readonly FilesSpaceAddress[]): Promise<readonly FilesSpaceLinkState[]> {
    this.statesAsked.push(addresses);
    return addresses.map((address) => this.stateOf(address));
  }

  async copyOf(address: FilesSpaceAddress): Promise<FilesSpaceFileCopy> {
    const state = this.stateOf(address);
    if (state.state !== "there" || state.entry.kind !== "file") {
      throw new Error("Only a file in the Files space is copied.");
    }
    const { entry } = state;
    return {
      name: entry.name,
      mediaType: entry.mediaType ?? "application/octet-stream",
      size: entry.size,
      origin: {
        filesSpaceId: this.filesSpaceId,
        filesSpaceName: this.filesSpaceName,
        path: entry.path,
      },
      open: async () => {
        this.opened.push(address.entryId);
        if (this.failingOpens.has(address.entryId)) throw new Error("The storage failed.");
        return Readable.from([Buffer.from(this.contents.get(address.entryId) ?? new Uint8Array())]);
      },
    };
  }

  async readFolder(
    sessionId: string,
    address: FilesSpaceAddress,
    limit: number,
  ): Promise<FolderReading> {
    const state = this.stateOf(address);
    const name = state.state === "there" ? state.entry.name : null;
    if (this.refusedSessions.has(sessionId)) {
      return { readable: false, name, why: "your Authority doesn't let you read Specs." };
    }
    if (state.state !== "there") return { readable: false, name, why: "it isn't there." };
    const children = this.children.get(address.entryId) ?? [];
    return {
      readable: true,
      name: state.entry.name,
      path: state.entry.path,
      filesSpaceName: this.filesSpaceName,
      entries: children.slice(0, limit),
      more: Math.max(0, children.length - limit),
    };
  }

  private stateOf({ entryId }: FilesSpaceAddress): FilesSpaceLinkState {
    return this.states.get(entryId) ?? { state: "gone", name: null };
  }

  private there(
    { filesSpaceId, entryId }: FilesSpaceAddress,
    entry: { name: string; path: string; kind: "file" | "folder"; size: number },
  ): FilesSpaceLinkState {
    const file = entry.kind === "file";
    return {
      state: "there",
      filesSpaceName: this.filesSpaceName,
      entry: {
        filesSpaceId,
        entryId,
        ...entry,
        modifiedAt: new Date("2026-12-01T10:00:00.000Z"),
        changeTag: file ? `tag-${entryId}` : null,
        mediaType: file ? mediaTypeOf(entry.name) : null,
        text: file ? true : null,
        nameProblems: [],
        itemCount: file ? null : (this.children.get(entryId)?.length ?? 0),
      },
    };
  }
}
