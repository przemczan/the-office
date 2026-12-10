/** The History tab narrowed to a folder and all below it, or to one file. */
export type HistorySearch = { readonly folder?: string; readonly file?: string };

/** The address's folder or file, a file winning over a folder, an empty one left out. */
export function historySearchOf(search: Record<string, unknown>): HistorySearch {
  const file = search["file"];
  if (typeof file === "string" && file !== "") return { file };
  const folder = search["folder"];
  if (typeof folder === "string" && folder !== "") return { folder };
  return {};
}

/** Find by name in the address: `q`, and `all=1` while it finds in every Files space. */
export type FolderSearch = { readonly q?: string; readonly all?: 1 };

/** The address's Find by name, an empty `q` left out, and `all` only beside a `q`. */
export function folderSearchOf(search: Record<string, unknown>): FolderSearch {
  // A `q` of digits alone reads back as a number.
  const read = search["q"];
  const q = typeof read === "number" ? String(read) : read;
  if (typeof q !== "string" || q === "") return {};
  const all = search["all"];
  return all === 1 || all === "1" ? { q, all: 1 } : { q };
}
