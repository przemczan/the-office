import { z } from "zod";

/** The folder of each Project's last chosen file, kept by this browser like the Project filter. */
export const LAST_FOLDER_STORAGE_KEY = "the-office.repository-file-folders";

const lastFoldersSchema = z.record(z.string(), z.string());

/** Where the Repository file window opens for the Project: the folder of its last chosen file. */
export function lastFolder(projectId: string): string {
  return storedFolders()[projectId] ?? "";
}

export function rememberFolder(projectId: string, folder: string): void {
  try {
    localStorage.setItem(
      LAST_FOLDER_STORAGE_KEY,
      JSON.stringify({ ...storedFolders(), [projectId]: folder }),
    );
  } catch {
    // Storage is blocked: the window opens at the top level again.
  }
}

function storedFolders(): Readonly<Record<string, string>> {
  try {
    const stored = localStorage.getItem(LAST_FOLDER_STORAGE_KEY);
    if (stored === null) return {};
    const parsed = lastFoldersSchema.safeParse(JSON.parse(stored));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}
