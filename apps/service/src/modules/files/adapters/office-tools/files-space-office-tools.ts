import { Readable } from "node:stream";
import { Injectable, type OnModuleInit } from "@nestjs/common";
import { FILES_SPACE_TOOL_NAMES, filesSpaceOnClashSchema } from "@the-office/contracts";
import { z } from "zod";
import { linesPartOf, wholeOf } from "../../../../platform/file-reading/lines-part.js";
import { pdfPagesOf, pdfTextOf } from "../../../../platform/file-reading/pdf-text.js";
import {
  baseNameOf,
  lineReading,
  linesBudget,
  linesWords,
  MODEL_PICTURE_MEDIA_TYPES,
  NO_PDF_TEXT,
  pdfTextWords,
  READING_INPUT_SHAPE,
  ReadingRefused,
  UNREADABLE_FILE,
  zipEntriesWords,
  zipEntryLinesBudget,
  zipEntryOpening,
  type ReadingAsked,
} from "../../../../platform/file-reading/reading-answers.js";
import type { LinesPart } from "../../../../platform/file-reading/text-lines.js";
import {
  zipEntriesOf,
  zipEntryLine,
  zipEntryOf,
  ZipUnreadable,
} from "../../../../platform/file-reading/zip-reading.js";
import {
  CORE_AREA,
  OfficeToolRegistry,
  type OfficeToolCall,
  type OfficeToolResult,
} from "../../../engine/index.js";
import { FilesSpaceBin } from "../../application/files-space-bin.js";
import { FilesSpaceFileReads, type FileToRead } from "../../application/files-space-file-reads.js";
import { FilesSpaceIndex } from "../../application/files-space-index.js";
import { FilesSpaceSearch } from "../../application/files-space-search.js";
import { FilesSpaceWorksPlaces } from "../../application/files-space-works-places.js";
import { FilesSpaceWorktrees } from "../../application/files-space-worktrees.js";
import { FilesSpaces } from "../../application/files-spaces.js";
import { ProjectSpaces } from "../../application/project-spaces.js";
import { madeByInSession } from "../../application/session-made-by.js";
import type { BinItem } from "../../domain/bin-item.js";
import type { FilesSpace } from "../../domain/files-space.js";
import { FilesSpaceNotFound, FilesSpaceRefused } from "../../domain/files-space-refused.js";
import type { StorageKind } from "../../domain/files-space-records.js";
import type { NamedProjectSpace } from "../../domain/project-space.js";
import { StorageFailure } from "../../domain/storage-failure.js";
import { FileKinds } from "../../ports/file-kinds.js";
import type { IndexedEntry } from "../../ports/files-space-index-repository.js";
import { SessionPeople } from "../../ports/session-people.js";
import { WorkWorktrees } from "../../ports/work-worktrees.js";
import { toFilesSpaceResponse } from "../http/files-space-responses.js";

/** The most bytes read whole to read a PDF's text, a picture or a zip, as an Attachment's limit. */
export const READ_WHOLE_LIMIT = 50 * 1024 * 1024;

const PDF_MEDIA_TYPE = "application/pdf";
const ZIP_MEDIA_TYPES: ReadonlySet<string> = new Set([
  "application/zip",
  "application/x-zip-compressed",
]);

const STORAGE_KIND_WORDS: Readonly<Record<StorageKind, string>> = {
  "local-disk": "local disk",
  "s3-compatible": "S3-compatible",
  smb: "SMB",
};

const FILES_SPACE_ID = z.string().describe("The Files space's id, as list_files_spaces gives it.");

const listFolderInput = z.object({
  filesSpaceId: FILES_SPACE_ID,
  folderId: z
    .string()
    .nullable()
    .optional()
    .describe("The folder's id, as a listing or search gives it; null or left out for the root."),
  after: z
    .string()
    .optional()
    .describe(
      "Where the next page starts, as the page before ends saying; left out for the first.",
    ),
});

const readFileInput = z.object({
  filesSpaceId: FILES_SPACE_ID,
  entryId: z
    .string()
    .optional()
    .describe("The file's id, as a listing or search gives it. Give this or path."),
  path: z
    .string()
    .optional()
    .describe(
      "The file's path from the Files space's root, such as reports/2026.md. Give this or entryId.",
    ),
  ...READING_INPUT_SHAPE,
});

const searchInput = z.object({
  query: z
    .string()
    .min(1)
    .describe("Words of the name, each matching the start of a word of it, whatever the case."),
  filesSpaceId: z
    .string()
    .optional()
    .describe("One Files space's id to search; every Files space when left out."),
});

const listBinInput = z.object({
  filesSpaceId: FILES_SPACE_ID,
  name: z
    .string()
    .min(1)
    .optional()
    .describe("Only the items whose name holds this, whatever the case."),
  after: z
    .string()
    .optional()
    .describe(
      "Where the next page starts, as the page before ends saying; left out for the first.",
    ),
});

const copyToWorktreeInput = z.object({
  filesSpaceId: FILES_SPACE_ID,
  entryId: z.string().describe("The file's or folder's id, as a listing or search gives it."),
  toPath: z
    .string()
    .min(1)
    .describe(
      "Where the copy goes, from the worktree's root, such as docs/brief.pdf; nothing may be there yet, and never in .git.",
    ),
});

const saveToFilesSpaceInput = z.object({
  fromPath: z
    .string()
    .min(1)
    .describe("The worktree's file or folder, from its root, such as dist/report.pdf."),
  filesSpaceId: FILES_SPACE_ID,
  folderId: z
    .string()
    .nullable()
    .describe(
      "The folder it goes into, by its id, as a listing or search gives it; null for the root.",
    ),
  onClash: filesSpaceOnClashSchema
    .default("ask")
    .describe(
      "Onto a name its folder already holds: replace (what is there goes to the bin; a folder is saved into), keep-both (a numbered name) or skip; ask, the default, refuses naming it so you can choose.",
    ),
});

/**
 * The Files space's hand-written Office tools (spec §2.17, "The Files space's Office tools"), those
 * with no route: `list_files_spaces` in Core; reading a folder, a file, a search and the bin, and
 * copying into the Task's worktree, in Read files; saving from the worktree in Write files, ruled
 * by the place it writes. The Office actions' tools are `FilesSpaceOfficeActions`'.
 */
@Injectable()
export class FilesSpaceOfficeTools implements OnModuleInit {
  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly filesSpaces: FilesSpaces,
    private readonly projectSpaces: ProjectSpaces,
    private readonly index: FilesSpaceIndex,
    private readonly fileReads: FilesSpaceFileReads,
    private readonly search: FilesSpaceSearch,
    private readonly bin: FilesSpaceBin,
    private readonly worktrees: FilesSpaceWorktrees,
    private readonly worksPlaces: FilesSpaceWorksPlaces,
    private readonly workWorktrees: WorkWorktrees,
    private readonly sessionPeople: SessionPeople,
    private readonly fileKinds: FileKinds,
  ) {}

  onModuleInit(): void {
    this.registerListFilesSpaces();
    this.registerListFolder();
    this.registerReadFile();
    this.registerSearch();
    this.registerListBin();
    this.registerCopyToWorktree();
    this.registerSaveToFilesSpace();
  }

  private registerListFilesSpaces(): void {
    this.registry.register({
      name: FILES_SPACE_TOOL_NAMES.listFilesSpaces,
      area: CORE_AREA,
      description:
        "Lists the Files spaces: each one's id, name, kind of storage, whether it is Unreachable, the Project spaces set in it, and each storage credential as set or not set, never its value.",
      input: z.object({}),
      run: () =>
        answered(async () => {
          const [filesSpaces, named] = await Promise.all([
            this.filesSpaces.list(),
            this.projectSpaces.named(),
          ]);
          if (filesSpaces.length === 0) return "There is no Files space yet.";
          return filesSpaces
            .map((filesSpace) => filesSpaceWords(filesSpace, named.get(filesSpace.id) ?? []))
            .join("\n");
        }),
    });
  }

  private registerListFolder(): void {
    this.registry.register({
      name: FILES_SPACE_TOOL_NAMES.listFolder,
      area: "filesSpace",
      description:
        "Lists one folder of a Files space, a page at a time, folders first: each entry's id, name, whether it is a file or a folder, its size, its modified time and its change tag, which a write over the file gives. The first page reads the folder again from its storage.",
      input: listFolderInput,
      authority: {
        group: "readFiles",
        title: "Read a Files space's folder",
        subject: (given) => ({
          kind: "files-space",
          id: (given as z.output<typeof listFolderInput>).filesSpaceId,
        }),
      },
      run: ({ filesSpaceId, folderId, after }) =>
        answered(async () => {
          const page = await this.index.folderPage(filesSpaceId, folderId ?? null, after);
          const where =
            page.folder.path === "" ? "The root folder" : `The folder ${page.folder.path}`;
          const lines = page.entries.map(entryLine);
          const more =
            page.next === null
              ? "That is all it holds."
              : `More follow: give after "${page.next}" for the next page.`;
          return `${where} (id ${page.folder.id}) holds:\n${lines.length === 0 ? "Nothing." : lines.join("\n")}\n\n${more}`;
        }),
    });
  }

  private registerReadFile(): void {
    this.registry.register({
      name: FILES_SPACE_TOOL_NAMES.readFile,
      area: "filesSpace",
      description:
        "Reads a file of a Files space by its id or its path, as read_attachment reads an Attachment, and gives its change tag, which a write over it, a move or a delete gives so a change since is refused. A text file is read by its lines, each with its number: give fromLine and lineCount for a slice, or a search phrase for the lines that hold it. A PDF's text is read the same way, a marker line before each page. A long file is read in slices: every answer ends by saying where it goes on. An image comes as the picture itself on an engine that shows pictures. A zip lists the files it holds; give entry to read one of them. Any other file answers its name, kind and size.",
      input: readFileInput,
      authority: {
        group: "readFiles",
        title: "Read a Files space's file",
        subject: (given) => {
          const { filesSpaceId, entryId } = given as z.output<typeof readFileInput>;
          return entryId === undefined
            ? { kind: "files-space", id: filesSpaceId }
            : { kind: "files-space-entry", id: entryId };
        },
      },
      run: ({ filesSpaceId, entryId, path, entry, ...reading }) =>
        answered(async () => {
          if ((entryId === undefined) === (path === undefined)) {
            throw new ReadingRefused("Give the file's entryId or its path, one of them.");
          }
          const file = await this.fileReads.fileToRead(
            filesSpaceId,
            entryId !== undefined ? { entryId } : { path: path ?? "" },
          );
          return this.fileAnswer(file, entry, reading);
        }),
    });
  }

  private registerSearch(): void {
    this.registry.register({
      name: FILES_SPACE_TOOL_NAMES.search,
      area: "filesSpace",
      description:
        "Finds files and folders by name, in one Files space or all of them, best match first: each with its Files space, path, id and kind. It reads the index, so it answers while a Files space is Unreachable.",
      input: searchInput,
      authority: {
        group: "readFiles",
        title: "Search the Files spaces",
        subject: (given) => ({
          kind: "files-space",
          id: (given as z.output<typeof searchInput>).filesSpaceId ?? "all",
        }),
      },
      run: ({ query, filesSpaceId }) =>
        answered(async () => {
          const hits = await this.search.search(query, filesSpaceId);
          if (hits.length === 0) return `Nothing is named like "${query}".`;
          return hits
            .map(
              ({ filesSpaceName, entry }) =>
                `- ${entry.path} in ${filesSpaceName} (Files space ${entry.filesSpaceId}) · ${entry.kind} ${entry.id}`,
            )
            .join("\n");
        }),
    });
  }

  private registerListBin(): void {
    this.registry.register({
      name: FILES_SPACE_TOOL_NAMES.listBin,
      area: "filesSpace",
      description:
        "Lists what is in a Files space's bin, newest deleted first, a page at a time: each item's id, name, where it was, why it is there (deleted, or replaced as one of a file's versions) and the day it is deleted for good. restore_from_bin puts one back.",
      input: listBinInput,
      authority: {
        group: "readFiles",
        title: "Read a Files space's bin",
        subject: (given) => ({
          kind: "files-space",
          id: (given as z.output<typeof listBinInput>).filesSpaceId,
        }),
      },
      run: ({ filesSpaceId, name, after }) =>
        answered(async () => {
          const page = await this.bin.page(filesSpaceId, name === undefined ? {} : { name }, after);
          if (page.items.length === 0) return "The bin holds nothing.";
          const more =
            page.next === null
              ? `That is all ${page.total} of them.`
              : `${page.total} in all: give after "${page.next}" for the next page.`;
          return `${page.items.map(binItemLine).join("\n")}\n\n${more}`;
        }),
    });
  }

  private registerCopyToWorktree(): void {
    this.registry.register({
      name: FILES_SPACE_TOOL_NAMES.copyToWorktree,
      area: "filesSpace",
      description:
        "Copies a file or folder of a Files space to a path inside the Task's worktree, making the folders up to it; never onto a path already there, outside the worktree or into .git. Each file is at most the Upload size limit. A copy is for reading or building: it is a plain worktree file, which a Stage's commit takes like any other, so commit it only when the work means to (remove it, or keep it where git ignores it, otherwise).",
      input: copyToWorktreeInput,
      authority: {
        group: "readFiles",
        title: "Copy from a Files space into the worktree",
        subject: (given) => ({
          kind: "files-space-entry",
          id: (given as z.output<typeof copyToWorktreeInput>).entryId,
        }),
        check: (_given, call) => this.noWorktreeRefusal(call),
      },
      run: ({ filesSpaceId, entryId, toPath }, { sessionId }) =>
        answered(async () => {
          const worktree = await this.worktreeOf(sessionId);
          const copied = await this.worktrees.copyToWorktree({
            filesSpaceId,
            entryId,
            worktree,
            toPath,
          });
          const what =
            copied.folders === 0
              ? `the file (${copied.bytes} bytes)`
              : `${copied.folders} ${copied.folders === 1 ? "folder" : "folders"} and ${copied.files} ${copied.files === 1 ? "file" : "files"} (${copied.bytes} bytes)`;
          return `Copied ${what} to ${copied.path} in the worktree. It is for reading or building; commit it only if the work means to.`;
        }),
    });
  }

  private registerSaveToFilesSpace(): void {
    this.registry.register({
      name: FILES_SPACE_TOOL_NAMES.saveToFilesSpace,
      area: "filesSpace",
      description:
        "Saves a file or folder of the Task's worktree into a folder of a Files space, uploaded as a user's upload is, a folder with all it holds. A name already there asks unless onClash says replace, keep-both or skip. Each file is at most the Upload size limit; a symbolic link is never followed: one inside a folder is left out, and one given is refused.",
      input: saveToFilesSpaceInput,
      authority: {
        group: "writeFiles",
        title: "Save from the worktree into a Files space",
        subject: (given) => ({
          kind: "files-space",
          id: (given as z.output<typeof saveToFilesSpaceInput>).filesSpaceId,
        }),
        check: (_given, call) => this.noWorktreeRefusal(call),
        placesOf: async (given, { sessionId }) => {
          const { filesSpaceId, folderId, fromPath, onClash } = saveToFilesSpaceInput.parse(given);
          const name = baseNameOf(fromPath.replace(/\/+$/, ""));
          return [
            await this.worksPlaces.ofFolder(sessionId, {
              filesSpaceId,
              folderId,
              onClash,
              ...(name !== "" && { name }),
            }),
          ];
        },
      },
      run: ({ fromPath, filesSpaceId, folderId, onClash }, { sessionId, allowedBy }) =>
        answered(async () => {
          const worktree = await this.worktreeOf(sessionId);
          const madeBy = await madeByInSession(this.sessionPeople, sessionId, allowedBy);
          const saved = await this.worktrees.saveToFilesSpace(
            { worktree, fromPath, filesSpaceId, folderId, onClash },
            madeBy,
          );
          return savedWords(saved);
        }),
    });
  }

  private async worktreeOf(sessionId: string): Promise<string> {
    const worktree = await this.workWorktrees.ofSession(sessionId);
    if (worktree === undefined) throw new FilesSpaceRefused([NO_WORKTREE]);
    return worktree.path;
  }

  private async noWorktreeRefusal({ sessionId }: OfficeToolCall): Promise<string | undefined> {
    return (await this.workWorktrees.ofSession(sessionId)) === undefined ? NO_WORKTREE : undefined;
  }

  private async fileAnswer(
    file: FileToRead,
    entry: string | undefined,
    reading: ReadingAsked,
  ): Promise<string | OfficeToolResult> {
    const opening = fileOpening(file);
    const isZip = ZIP_MEDIA_TYPES.has(file.mediaType.toLowerCase());
    if (entry !== undefined && !isZip) {
      throw new ReadingRefused(
        "entry reads one file in a zip, and this file is no zip; leave entry out.",
      );
    }
    if (file.text) {
      return linesWords(
        opening,
        await linesPartOf(await file.open(), lineReading(reading), linesBudget(opening)),
      );
    }
    const isPdf = file.mediaType.toLowerCase() === PDF_MEDIA_TYPE;
    const isPicture = MODEL_PICTURE_MEDIA_TYPES.has(file.mediaType.toLowerCase());
    if (!isPdf && !isPicture && !isZip) return `${opening}. ${UNREADABLE_FILE}`;
    if (file.size > READ_WHOLE_LIMIT) {
      return `${opening}. It is over the ${READ_WHOLE_LIMIT} bytes The Office reads whole, so it can't be read here; copy it to the worktree to work with it.`;
    }
    const content = await wholeOf(await file.open());
    if (isPicture) {
      return {
        text: `${opening}.`,
        isError: false,
        pictures: [{ name: file.entry.name, mediaType: file.mediaType, content }],
      };
    }
    if (isPdf) {
      return pdfTextWords(
        opening,
        await pdfLines(content, reading, linesBudget(opening)),
        NO_PDF_TEXT,
      );
    }
    if (entry === undefined) {
      const entries = await zipEntriesOf(content);
      return zipEntriesWords(
        opening,
        await linesPartOf(
          Readable.from([entries.map(zipEntryLine).join("\n")]),
          lineReading(reading),
          linesBudget(opening),
        ),
      );
    }
    return this.zipEntryAnswer(opening, content, entry, reading);
  }

  private async zipEntryAnswer(
    opening: string,
    zip: Uint8Array,
    path: string,
    reading: ReadingAsked,
  ): Promise<string | OfficeToolResult> {
    const found = await zipEntryOf(zip, path, READ_WHOLE_LIMIT);
    if (found === undefined) {
      throw new ReadingRefused(
        `This zip holds no file "${path}"; read it without entry for the files it holds.`,
      );
    }
    const entryOpening = zipEntryOpening(opening, found.entry);
    const budget = zipEntryLinesBudget(opening, path);
    const { mediaType, text } = this.fileKinds.judge(path, found.content, true);
    if (text) {
      return linesWords(
        entryOpening,
        await linesPartOf(
          Readable.from([Buffer.from(found.content)]),
          lineReading(reading),
          budget,
        ),
      );
    }
    if (MODEL_PICTURE_MEDIA_TYPES.has(mediaType.toLowerCase())) {
      return {
        text: `${entryOpening}.`,
        isError: false,
        pictures: [{ name: baseNameOf(path), mediaType, content: found.content }],
      };
    }
    if (mediaType.toLowerCase() === PDF_MEDIA_TYPE) {
      return pdfTextWords(
        entryOpening,
        await pdfLines(found.content, reading, budget),
        NO_PDF_TEXT,
      );
    }
    return `${entryOpening}. ${UNREADABLE_FILE}`;
  }
}

const NO_WORKTREE =
  "This Thread has no Task's worktree, so files can't be carried between it and a Files space.";

/** A PDF's text by its lines, a marker line before each page. */
async function pdfLines(
  content: Uint8Array,
  reading: ReadingAsked,
  budget: number,
): Promise<LinesPart> {
  let text: string;
  try {
    text = pdfTextOf(await pdfPagesOf(content));
  } catch {
    throw new ReadingRefused(
      "The Office couldn't pull the text out of this PDF, so it can't be read.",
    );
  }
  return linesPartOf(Readable.from([text]), lineReading(reading), budget);
}

/** The words naming a file read, with its change tag. */
function fileOpening(file: FileToRead): string {
  const kind = file.text ? `text file, ${file.mediaType}` : file.mediaType;
  return `${file.entry.path} in ${file.filesSpaceName} (file ${file.entry.id}; ${kind}, ${file.size} bytes; change tag ${file.changeTag ?? "none"})`;
}

/** A Files space as list_files_spaces names it: never a credential's value, only whether it is set. */
function filesSpaceWords(filesSpace: FilesSpace, named: readonly NamedProjectSpace[]): string {
  const reach =
    filesSpace.unreachable === null
      ? "reachable"
      : `Unreachable since ${filesSpace.unreachable.since.toISOString()}: ${filesSpace.unreachable.error}`;
  const projectSpaces =
    named.length === 0
      ? "none"
      : named
          .map(
            ({ projectName, projectId, folderId }) =>
              `${projectName} (Project ${projectId}) in folder ${folderId}`,
          )
          .join("; ");
  const credentials = Object.entries(
    toFilesSpaceResponse(filesSpace, named, undefined).credentials,
  ).map(([field, state]) => `${field} ${state?.set === true ? "set" : "not set"}`);
  return [
    `- ${filesSpace.name} (Files space ${filesSpace.id}) · ${STORAGE_KIND_WORDS[filesSpace.settings.kind]} · ${reach}`,
    `  Project spaces: ${projectSpaces}`,
    `  Credentials: ${credentials.length === 0 ? "none needed" : credentials.join(", ")}`,
  ].join("\n");
}

function entryLine(entry: IndexedEntry): string {
  const modified = entry.modifiedAt?.toISOString() ?? "unknown";
  if (entry.kind === "folder") {
    return `- ${entry.name}/ · folder ${entry.id} · ${entry.itemCount ?? 0} items · modified ${modified}`;
  }
  return `- ${entry.name} · file ${entry.id} · ${entry.size} bytes · modified ${modified} · change tag ${entry.changeTag ?? "none"}`;
}

function binItemLine(item: BinItem): string {
  const why = item.reason === "replaced" ? "replaced (a version)" : "deleted";
  return `- ${item.name} · ${item.kind} · bin item ${item.id} · was at ${item.wasAt} · ${why} ${item.deletedAt.toISOString()} · deleted for good on ${item.deleteForGoodAt.toISOString().slice(0, 10)}`;
}

function savedWords(saved: Awaited<ReturnType<FilesSpaceWorktrees["saveToFilesSpace"]>>): string {
  const lines: string[] = [];
  if (saved.entry === null) {
    lines.push("Skipped: its folder already holds that name.");
  } else {
    const counts =
      saved.entry.kind === "file"
        ? ""
        : ` (${saved.folders} ${saved.folders === 1 ? "folder" : "folders"} and ${saved.files} ${saved.files === 1 ? "file" : "files"})`;
    lines.push(`Saved ${saved.entry.path} (${saved.entry.kind} ${saved.entry.id})${counts}.`);
  }
  if (saved.entry !== null && saved.skipped.length > 0) {
    lines.push(`Skipped onto names already there: ${saved.skipped.join(", ")}.`);
  }
  if (saved.leftOut.length > 0) {
    lines.push(
      `Left out, as symbolic links and special files are never followed: ${saved.leftOut.join(", ")}.`,
    );
  }
  return lines.join(" ");
}

/** The Files space's refusals answer the Agent in words it can act on; anything else fails the call. */
async function answered(read: () => Promise<string | OfficeToolResult>): Promise<OfficeToolResult> {
  try {
    const answer = await read();
    return typeof answer === "string" ? { text: answer, isError: false } : answer;
  } catch (error) {
    if (
      error instanceof FilesSpaceRefused ||
      error instanceof FilesSpaceNotFound ||
      error instanceof StorageFailure ||
      error instanceof ReadingRefused ||
      error instanceof ZipUnreadable
    ) {
      return { text: error.message, isError: true };
    }
    throw error;
  }
}
