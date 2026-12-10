import type { FileToUpload } from "../../shell/files-spaces/files-space-progress-context.ts";

// What reaches the page to upload (spec screens/files-spaces.md, "Uploading", "Dragging"): files
// picked or dropped, a folder keeping the folders inside it.

/** The type a row's drag carries: the ids of the files and folders it moves. */
export const ENTRY_DRAG_TYPE = "application/x-office-files-space-entries";

/** Whether a drag carries files from the computer. */
export function carriesFiles(dataTransfer: DataTransfer | null): boolean {
  return dataTransfer !== null && [...dataTransfer.types].includes("Files");
}

/** Whether a drag carries rows of the listing. */
export function carriesEntries(dataTransfer: DataTransfer | null): boolean {
  return dataTransfer !== null && [...dataTransfer.types].includes(ENTRY_DRAG_TYPE);
}

/** The ids a row's drag carries; none when it carries anything else. */
export function draggedEntryIds(dataTransfer: DataTransfer): string[] {
  try {
    const ids: unknown = JSON.parse(dataTransfer.getData(ENTRY_DRAG_TYPE) || "[]");
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Files picked in the browser's own picker; a folder's keep their path inside it. */
export function pickedFiles(files: FileList | null): FileToUpload[] {
  return [...(files ?? [])].map((file) => ({
    file,
    relativePath: file.webkitRelativePath === "" ? file.name : file.webkitRelativePath,
  }));
}

/** Files and folders dropped from the computer, each folder read through to its files. */
export async function droppedFiles(dataTransfer: DataTransfer): Promise<FileToUpload[]> {
  const entries = [...dataTransfer.items]
    .filter((item) => item.kind === "file")
    .map((item) => item.webkitGetAsEntry?.() ?? null);
  if (entries.length === 0 || entries.some((entry) => entry === null)) {
    return pickedFiles(dataTransfer.files);
  }
  const files = await Promise.all(entries.map((entry) => filesUnder(entry as FileSystemEntry, "")));
  return files.flat();
}

async function filesUnder(entry: FileSystemEntry, above: string): Promise<FileToUpload[]> {
  const relativePath = above === "" ? entry.name : `${above}/${entry.name}`;
  if (isFileEntry(entry)) {
    const file = await new Promise<File>((resolve, reject) => entry.file(resolve, reject));
    return [{ file, relativePath }];
  }
  if (!isDirectoryEntry(entry)) return [];
  const children = await everyEntryOf(entry.createReader());
  const files = await Promise.all(children.map((child) => filesUnder(child, relativePath)));
  return files.flat();
}

/** A folder reader answers a batch at a time, until an empty one. */
async function everyEntryOf(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  const entries: FileSystemEntry[] = [];
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    );
    if (batch.length === 0) return entries;
    entries.push(...batch);
  }
}

function isFileEntry(entry: FileSystemEntry): entry is FileSystemFileEntry {
  return entry.isFile;
}

function isDirectoryEntry(entry: FileSystemEntry): entry is FileSystemDirectoryEntry {
  return entry.isDirectory;
}
