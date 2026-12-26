const PLAIN_TEXT = "text/plain; charset=utf-8";

const CONTENT_TYPES: ReadonlyMap<string, string> = new Map([
  ["html", "text/html; charset=utf-8"],
  ["js", "text/javascript; charset=utf-8"],
  ["mjs", "text/javascript; charset=utf-8"],
  ["css", "text/css; charset=utf-8"],
  ["json", "application/json; charset=utf-8"],
  ["svg", "image/svg+xml; charset=utf-8"],
  ["csv", "text/csv; charset=utf-8"],
  ["woff2", "font/woff2"],
  ["png", "image/png"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["gif", "image/gif"],
  ["webp", "image/webp"],
]);

/** What a tool's file is served as, by its extension; text a browser only shows when unknown. */
export function contentTypeOf(path: string): string {
  const extension = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase();
  return CONTENT_TYPES.get(extension ?? "") ?? PLAIN_TEXT;
}
