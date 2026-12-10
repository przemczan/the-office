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
