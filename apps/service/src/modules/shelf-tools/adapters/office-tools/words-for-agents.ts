import { SHELF_TOOL_LOOK_COLOURS } from "@the-office/contracts";
import { authorWords } from "../../domain/author-words.js";
import { NEWEST_FORMAT } from "../../domain/declaration.js";
import { GUIDE_EXAMPLE } from "../../domain/guide-example.js";
import { KEPT_VERSIONS, type ShelfTool } from "../../domain/shelf-tool.js";
import {
  VERSION_BYTES,
  VERSION_FILES,
  WRITTEN_FILE_BYTES,
  type ToolFile,
} from "../../domain/tool-files.js";
import type { KeptVersion } from "../../ports/shelf-tool-repository.js";

const KB = 1024;

export function toolLine({ id, name, whatItDoes, versionInUse, switchedOff }: ShelfTool): string {
  const state = switchedOff ? `, switched off by ${authorWords(switchedOff.by)}` : "";
  return `${name}, id ${id}: ${whatItDoes} Version ${versionInUse} is in use${state}.`;
}

/** A tool as `read_shelf_tool` answers it: the files are those of the version in use. */
export function toolWords(
  tool: ShelfTool,
  versions: readonly KeptVersion[],
  files: readonly ToolFile[],
): string {
  return [
    toolLine(tool),
    `Its mark: icon ${tool.icon}, colour ${tool.colour}.`,
    `## Files of version ${tool.versionInUse}\n\n${files
      .map(({ path, content }) => `- ${path} (${content.byteLength} bytes)`)
      .join("\n")}`,
    `## Versions, newest first\n\n${versions.map(versionLine).join("\n")}`,
    `Read a file with read_shelf_tool_file. A change is made from version ${tool.versionInUse}, the one in use.`,
  ].join("\n\n");
}

function versionLine({ number, changed, author, madeAt, madeFrom }: KeptVersion): string {
  const from = madeFrom === null ? "" : `, from version ${madeFrom}`;
  return `- Version ${number}: ${changed} (by ${authorWords(author)}, ${madeAt.toISOString()}${from})`;
}

/** The guide (spec §2.19), made from the limits and names The Office checks a tool by. */
export function guideWords(): string {
  return `# Building a tool for the Tool shelf

A tool is one page of a few small files, which every user of The Office opens from the shelf. Make it with create_shelf_tool and change it with change_shelf_tool. Each call saves one version, with every file it writes, edits or deletes, and puts it in use at once.

## The declaration

Every tool has the file tool.json: { "format": ${NEWEST_FORMAT}, "page": "index.html" }. "page" is the path of the .html file that opens. A field this Office doesn't know is refused.

## Files

- Paths are relative, of letters, digits, ".", "_", "-" and "/".
- A file is at most ${WRITTEN_FILE_BYTES / KB} KB: split a larger one. A tool holds at most ${VERSION_FILES} files and ${VERSION_BYTES / KB / KB} MB. The newest ${KEPT_VERSIONS} versions are kept.
- Every file the page loads must be in the tool, by a relative path. Nothing loads from elsewhere, so there are no libraries from a CDN.
- Scripts may be modules that import each other: import { split } from "./split.js", its path starting with "./" or "../".

## The Office's own files, in every tool

- office.css gives the page The Office's fonts, its colours in the user's Palette, light or dark, and plain controls. Load it first; your own rules win over it. class="primary" and class="danger" style a button.
- Its colours are custom properties: ${SHELF_TOOL_LOOK_COLOURS.map((name) => `--${name}`).join(", ")}. Its fonts are --font-sans and --font-mono. Use them rather than colours of your own.
- office.js sets the global office, for a script and a module alike. office.copy(text) copies text, on the user's press alone, and answers whether it did.

## What the page can do

Run scripts, draw (canvas and SVG, pictures at blob: and data: addresses), use forms, and give the user a file to save, by a link with "download" to a blob: address. Handle a form's submit event yourself, as a form sends nothing.

## What it can't do

- Save anything: no localStorage, IndexedDB or cookies. What the user typed is gone when the tool closes, so say so where it matters.
- Reach the internet or The Office: no fetch, no WebSocket, and nothing of The Office's work can be read or made.
- Open a window, a link or a dialog (alert, confirm, prompt), or run text as code (eval).
- Leave its page: a tool is one page, so a link to another .html file of its own, or location.reload(), stops it as a link to a site does. Show another view by changing what the page shows; a link to a place in the page (#later) is fine.

Tell the user plainly when what they ask for needs one of these.

## Make it work well

- It opens on a phone too: lay it out for a width of 360 pixels up, with controls 44 pixels high there.
- Write with textContent, not innerHTML, what the user typed.

## A small example

${GUIDE_EXAMPLE.map(({ path, text }) => `${path}:\n\n\`\`\`\n${text}\`\`\``).join("\n\n")}`;
}
