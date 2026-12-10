import { extractText } from "unpdf";

/**
 * A PDF's text as it is kept and read by lines (spec §2.1): each page after a marker line naming
 * it, so a reader knows which page a line is on. Empty when no page has text, as in a scan.
 */
export function pdfTextOf(pages: readonly string[]): string {
  if (pages.every((page) => page.trim() === "")) return "";
  return pages
    .map((page, index) => `${pageMarker(index + 1, pages.length)}\n${page.trimEnd()}`)
    .join("\n");
}

function pageMarker(page: number, pageCount: number): string {
  return `--- Page ${page} of ${pageCount} ---`;
}

/**
 * Each page's text of a PDF, in order, empty for a page with none, through PDF.js (unpdf): plain
 * JavaScript, so nothing to install on the workstation. Throws when the PDF can't be read.
 */
export async function pdfPagesOf(content: Uint8Array): Promise<readonly string[]> {
  // PDF.js takes the bytes it is given over, so it gets a copy of its own.
  const { text } = await extractText(new Uint8Array(content), { mergePages: false });
  return text;
}
