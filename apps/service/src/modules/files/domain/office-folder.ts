// The Office's own folder (spec §2.17, "The Office's own folder"): at each Files space's root, on
// the same storage as the files, left out of listings, the index and Rescan.

/** The folder's name at a Files space's root. */
export const OFFICE_FOLDER = ".office";

/** Where the bin's files lie, from the root. */
export const OFFICE_BIN_FOLDER = `${OFFICE_FOLDER}/bin`;

/** Where unfinished uploads' parts lie, from the root. */
export const OFFICE_UPLOADS_FOLDER = `${OFFICE_FOLDER}/uploads`;

/** Whether a path from the root is The Office's own folder or below it. */
export function isInOfficeFolder(path: string): boolean {
  return path === OFFICE_FOLDER || path.startsWith(`${OFFICE_FOLDER}/`);
}
