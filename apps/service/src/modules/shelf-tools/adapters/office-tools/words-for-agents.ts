import { SHELF_TOOL_LOOK_COLOURS, type ShelfToolCallRefusalCode } from "@the-office/contracts";
import { authorWords } from "../../domain/author-words.js";
import { NEWEST_FORMAT } from "../../domain/declaration.js";
import { GUIDE_EXAMPLE } from "../../domain/guide-example.js";
import {
  RECEIVED_BYTES,
  REDIRECTS,
  REQUEST_MS,
  REQUESTS_A_MINUTE,
  REQUESTS_AT_ONCE,
  SENT_BYTES,
} from "../../domain/internet-limits.js";
import {
  DATA_BYTES,
  DATA_VALUES,
  VALUE_BYTES,
  VALUE_NAME_LENGTH,
  type SavedData,
} from "../../domain/saved-data.js";
import { KEPT_VERSIONS, type ShelfTool } from "../../domain/shelf-tool.js";
import { ACCESS_KEYS, type AccessKey } from "../../domain/tool-access.js";
import {
  FETCHED_FILE_BYTES,
  textOf,
  VERSION_BYTES,
  VERSION_FILES,
  WRITTEN_FILE_BYTES,
  type ToolFile,
} from "../../domain/tool-files.js";
import type { KeptVersion } from "../../ports/shelf-tool-repository.js";

const KB = 1024;
const MB = KB * KB;

/** What each entry of the access list lets a tool do. */
const ACCESS_WORDS: Readonly<Record<AccessKey, string>> = {
  "reach-home-network":
    "send requests to the devices on the user's home network, such as a router, a meter or a server, and read what they answer.",
};

/** What each code of a refused call means for the tool's code. */
const REFUSAL_WORDS: Readonly<Record<ShelfToolCallRefusalCode, string>> = {
  "not-allowed":
    "access the tool lacks. A user could allow it on the tool's Access tab, if tool.json asks for it. Every call gets it too while the user shares a tab with an Agent that may operate it.",
  "address-refused": "an address no tool ever reaches, such as The Office's own.",
  limit: "past a limit of size, number or time.",
  "switched-off": "the tool is switched off or removed.",
  "reload-first": "another version is in use now. Ask the user to reload the tool.",
  "convert-first":
    "the saved data has an older shape. Call office.data.convert before anything else.",
  "no-answer": "the request got no usable answer, or The Office didn't answer.",
  "wrong-call": "the call itself is wrong, so the tool's code needs a fix.",
};

export function toolLine({ id, name, whatItDoes, versionInUse, switchedOff }: ShelfTool): string {
  const state = switchedOff ? `, switched off by ${authorWords(switchedOff.by)}` : "";
  return `${name}, id ${id}: ${whatItDoes} Version ${versionInUse} is in use${state}.`;
}

/** A tool as `read_shelf_tool` answers it: the files are those of the version in use. */
export function toolWords(
  tool: ShelfTool,
  versions: readonly KeptVersion[],
  files: readonly ToolFile[],
  data: SavedData,
): string {
  const asked =
    versions.find(({ number }) => number === tool.versionInUse)?.declaration.access ?? {};
  return [
    toolLine(tool),
    `Its mark: icon ${tool.icon}, colour ${tool.colour}.`,
    `## Files of version ${tool.versionInUse}\n\n${files
      .map(
        ({ path, content, fetchedFrom }) =>
          `- ${path} (${content.byteLength} bytes${fetchedFrom === null ? "" : `, fetched from ${fetchedFrom}`})`,
      )
      .join("\n")}`,
    `Its saved data: ${data.values} values, ${data.bytes} bytes, in format ${data.dataFormat}. Only the tool and the users read them.`,
    `Its access: ${accessWords(asked, tool)}`,
    `## Versions, newest first\n\n${versions.map(versionLine).join("\n")}`,
    `Read a file with read_shelf_tool_file. A change is made from version ${tool.versionInUse}, the one in use.`,
  ].join("\n\n");
}

function accessWords(asked: Readonly<Partial<Record<AccessKey, string>>>, tool: ShelfTool): string {
  const keys = ACCESS_KEYS.filter((key) => asked[key] !== undefined);
  return keys.length === 0
    ? "it asks for none."
    : `${keys.map((key) => `${key} is ${tool.access[key] ?? "off"}`).join(", ")}. Only a user allows it, on the tool's Access tab.`;
}

/** A file as an Agent reads it: a large fetched one never passes through the Agent. */
export function fileWords(file: ToolFile): string {
  const { path, content, fetchedFrom } = file;
  return fetchedFrom !== null && content.byteLength > WRITTEN_FILE_BYTES
    ? `${path} was fetched from ${fetchedFrom}. It has ${content.byteLength} bytes, too many to read here.`
    : textOf(file);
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

Every tool has the file tool.json: { "format": ${NEWEST_FORMAT}, "page": "index.html" }. A field this Office doesn't know is refused.

- "page" is the path of the .html file that opens.
- "dataFormat", 1 when left out, is the shape of the saved data. Raise it by one only when you change that shape, and convert the data (below).
- "access" is what the tool asks the users to allow, each with its reason in one line for them: { "reach-home-network": "To read the power meter." }. It may ask for:
${ACCESS_KEYS.map((key) => `  - ${key}: ${ACCESS_WORDS[key]}`).join("\n")}
- Access starts off, and is off again after every new version. Only a user allows it, on the tool's Access tab, so tell them to after each change you make to a tool that asks for it.

## Files

- Paths are relative, of letters, digits, ".", "_", "-" and "/".
- A file is at most ${WRITTEN_FILE_BYTES / KB} KB: split a larger one. A tool holds at most ${VERSION_FILES} files and ${VERSION_BYTES / MB} MB. The newest ${KEPT_VERSIONS} versions are kept.
- Every file the page loads must be in the tool, by a relative path. Nothing loads from elsewhere, never from a CDN as it runs. For a library, use add_shelf_tool_file_from_address: The Office fetches one file, of at most ${FETCHED_FILE_BYTES / MB} MB, and keeps it in the tool. Pick a build in one file, and load it by its path in the tool.
- Scripts may be modules that import each other: import { split } from "./split.js", its path starting with "./" or "../".

## The Office's own files, in every tool

- office.css gives the page The Office's fonts, its colours in the user's Palette, light or dark, and plain controls. Load it first; your own rules win over it. class="primary" and class="danger" style a button.
- Its colours are custom properties: ${SHELF_TOOL_LOOK_COLOURS.map((name) => `--${name}`).join(", ")}. Its fonts are --font-sans and --font-mono. Use them rather than colours of your own.
- office.js sets the global office, for a script and a module alike. office.copy(text) copies text, on the user's press alone, and answers whether it did.

## Saving data

The Office keeps a tool's data: values by name, each anything JSON holds, the same on every device and for every user. No other tool reads it. Every call answers a promise.

- await office.data.get(name): the value, or undefined when there is none.
- await office.data.set(name, value): saves it over what was there.
- await office.data.change(name, (before) => after): saves what the function returns and answers it. When someone else changed the value meanwhile, the function runs again with the new one. Use it whenever the new value depends on the old, so two devices never lose each other's change.
- await office.data.delete(name).
- await office.data.list(startsWith): the names saved, all of them or those that start so.
- office.data.onChange((names) => …): called when the data changed elsewhere, on another device or by a user, with the names, or null when any may have. Read them again and show them. It answers a function that stops it.
- Limits: a value ${VALUE_BYTES / MB} MB, a tool ${DATA_BYTES / MB} MB and ${DATA_VALUES} values, a name ${VALUE_NAME_LENGTH} characters. Save a list that grows as a value per entry, such as "entry/2026-01-31", not as one value.
- It is no place for a password or a key: the data is plain, in The Office's backups too.

When a new version keeps its data in another shape, raise "dataFormat" and convert the data before any other office.data call, as the page starts:

    await office.data.convert((values, from) => newValues);

"values" is an object of every saved value by its name, "from" the format they have, and what the function returns, such an object too, takes the place of them all. The Office keeps a copy of the data first and applies the conversion whole and once; with nothing to convert the function isn't called. Leave the call in later versions, and have it handle every earlier format, as a user may bring an old copy back.

## Reaching the internet

await office.fetch(address, { method, headers, body }) sends the request from The Office's server and answers a Response, as the browser's own fetch does, so response.ok, response.json() and response.text() work. The browser's fetch itself is refused.

- Any http or https address on the internet works, a site that allows no other page's requests too. It carries no cookie or sign-in of the user's.
- The home network needs the access "reach-home-network". The Office itself and its workstation are always refused.
- Limits: ${REQUEST_MS / 1000} seconds, ${SENT_BYTES / MB} MB sent, ${RECEIVED_BYTES / MB} MB received and ${REDIRECTS} redirects a request; ${REQUESTS_AT_ONCE} at once and ${REQUESTS_A_MINUTE} a minute a tool. An answer comes whole, never as a stream.

office.openLink(address), on the user's press alone, opens an http or https address in a new tab.

## When a call is refused

An office.data or office.fetch call that is refused throws an Error with a "code" and a "message" in words for the user: catch it and show the message. The codes:

${Object.entries(REFUSAL_WORDS)
  .map(([code, words]) => `- ${code}: ${words}`)
  .join("\n")}

## What the page can do

Run scripts, draw (canvas and SVG, pictures at blob: and data: addresses), use forms, and give the user a file to save, by a link with "download" to a blob: address. Handle a form's submit event yourself, as a form sends nothing.

## What it can't do

- Keep anything in the browser: no localStorage, IndexedDB or cookies. Use office.data.
- Send a request itself: no fetch, XMLHttpRequest or WebSocket. Use office.fetch.
- Read or make anything of The Office's work, such as its Tasks, or run while it is closed.
- Open a window or a dialog (alert, confirm, prompt), or run text as code (eval).
- Leave its page: a tool is one page, so a link to another .html file of its own, or location.reload(), stops it as a link to a site does. Show another view by changing what the page shows; a link to a place in the page (#later) is fine.

Tell the user plainly when what they ask for needs one of these.

## Make it work well

- It opens on a phone too: lay it out for a width of 360 pixels up, with controls 44 pixels high there.
- Write with textContent, not innerHTML, what the user typed.

## A small example

${GUIDE_EXAMPLE.map(({ path, text }) => `${path}:\n\n\`\`\`\n${text}\`\`\``).join("\n\n")}`;
}
