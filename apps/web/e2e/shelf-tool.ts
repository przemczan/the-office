import { createHash } from "node:crypto";
import { queryOfficeDatabase } from "./office-database.ts";

/** The files of one version, their text by path. */
export type ToolFiles = Readonly<Record<string, string>>;

export interface SeededVersion {
  /** The line saying what changed. */
  readonly changed: string;
  readonly files: ToolFiles;
}

/**
 * Puts a tool on the Tool shelf in the service's own shape, as only an Agent makes one, with its
 * last version in use, or waiting for the user's review; gives its id. No event is sent, so a page open meanwhile doesn't show it.
 */
export async function seedShelfTool({
  name,
  whatItDoes,
  icon = "wrench",
  colour = "blue",
  versions,
  sites = null,
  lastWaits = false,
}: {
  readonly name: string;
  readonly whatItDoes: string;
  readonly icon?: string;
  readonly colour?: string;
  readonly versions: readonly [SeededVersion, ...SeededVersion[]];
  /** The sites the version in use is held to; any on the internet with null. */
  readonly sites?: readonly string[] | null;
  /** The last version waits for the user, and the one before it, if any, is in use. */
  readonly lastWaits?: boolean;
}): Promise<string> {
  const toolId = crypto.randomUUID();
  await queryOfficeDatabase(
    `insert into shelf_tools (id, name, what_it_does, icon, colour, version_in_use, waiting_version, last_version, sites)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      toolId,
      name,
      whatItDoes,
      icon,
      colour,
      lastWaits ? versions.length - 1 || null : versions.length,
      lastWaits ? versions.length : null,
      versions.length,
      sites && JSON.stringify(sites),
    ],
  );
  for (const [index, version] of versions.entries()) {
    await seedVersion(toolId, index + 1, version);
  }
  return toolId;
}

async function seedVersion(
  toolId: string,
  number: number,
  { changed, files }: SeededVersion,
): Promise<void> {
  const declared = files["tool.json"];
  if (declared === undefined) throw new Error("A tool needs its declaration, tool.json.");
  await queryOfficeDatabase(
    `insert into shelf_tool_versions
       (tool_id, number, changed, files_changed, author, made_at, made_from, declaration)
     values ($1, $2, $3, $4, $5, now(), $6, $7)`,
    [
      toolId,
      number,
      changed,
      Object.keys(files).length,
      { kind: "person", roleKey: "cto" },
      number === 1 ? null : number - 1,
      storedDeclaration(declared),
    ],
  );
  for (const [path, text] of Object.entries(files)) {
    const content = Buffer.from(text);
    const hash = createHash("sha256").update(content).digest("hex");
    // One statement, so no other test's tool deleted for good takes the content away between them.
    await queryOfficeDatabase(
      `with saved_content as (
         insert into shelf_tool_file_contents (hash, content) values ($4, $6)
         on conflict (hash) do nothing
       )
       insert into shelf_tool_files (tool_id, version, path, hash, bytes)
       values ($1, $2, $3, $4, $5)`,
      [toolId, number, path, hash, content.byteLength, content],
    );
  }
}

interface DeclaredBackground {
  readonly file: string;
  readonly events?: readonly string[];
  readonly why?: string;
  readonly schedule?: {
    readonly times: readonly string[];
    readonly weekdays: readonly number[];
    readonly why: string;
  };
}

/** `tool.json` as the service keeps it: the background part's reasons stand with the access's. */
function storedDeclaration(text: string): object {
  const declared = JSON.parse(text) as {
    readonly access?: Readonly<Record<string, string>>;
    readonly secrets?: Readonly<Record<string, object>>;
    readonly background?: DeclaredBackground;
  };
  if (declared.secrets) {
    return {
      ...declared,
      secrets: Object.fromEntries(
        Object.entries(declared.secrets).map(([name, secret]) => [name, { before: "", ...secret }]),
      ),
    };
  }
  if (!declared.background) return declared;
  const { file, events = [], why, schedule } = declared.background;
  return {
    ...declared,
    access: {
      ...declared.access,
      ...(why !== undefined && { "run-in-background": why }),
      ...(schedule && { "run-on-schedule": schedule.why }),
    },
    background: {
      file,
      events,
      schedule: schedule
        ? { kind: "times-of-day", times: schedule.times, weekdays: schedule.weekdays }
        : null,
    },
  };
}

/**
 * A tool of several files that does all a tool can: its modules import each other, it draws a
 * picture, gives a file to save and copies on a press.
 */
export const TIP_SPLITTER_FILES: ToolFiles = {
  "tool.json": `{ "format": 1, "page": "index.html" }\n`,
  "index.html": `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Tip splitter</title>
    <link rel="stylesheet" href="office.css" />
    <link rel="stylesheet" href="splitter.css" />
    <script src="office.js"></script>
    <script type="module" src="main.js"></script>
  </head>
  <body>
    <form id="bill">
      <label>Bill <input name="total" type="number" min="0" step="0.01" value="80" /></label>
      <label>People <input name="people" type="number" min="1" value="4" /></label>
    </form>
    <p>Each pays <strong id="each"></strong></p>
    <img id="drawing" alt="Each one's part" />
    <p>
      <button id="copy" type="button">Copy</button>
      <button id="save" type="button">Save as CSV</button>
    </p>
  </body>
</html>
`,
  "splitter.css": `form { display: grid; gap: 12px; max-width: 320px; }
body { padding: 20px; }
`,
  "split.js": `export const split = (total, people) => (total / people).toFixed(2);
`,
  "drawing.js": `export const draw = (people) =>
  new Promise((resolve) => {
    const canvas = document.createElement("canvas");
    canvas.width = 300;
    canvas.height = 24;
    const context = canvas.getContext("2d");
    for (let person = 0; person < people; person += 1) {
      context.fillStyle = person % 2 === 0 ? "#3b82f6" : "#93c5fd";
      context.fillRect((300 / people) * person, 0, 300 / people, 24);
    }
    canvas.toBlob((blob) => resolve(URL.createObjectURL(blob)));
  });
`,
  "main.js": `import { draw } from "./drawing.js";
import { split } from "./split.js";

const form = document.querySelector("#bill");
const each = document.querySelector("#each");

const show = async () => {
  const people = Number(form.people.value) || 1;
  each.textContent = split(Number(form.total.value), people);
  document.querySelector("#drawing").src = await draw(people);
};
form.addEventListener("input", show);
form.addEventListener("submit", (event) => event.preventDefault());
show();

document.querySelector("#copy").addEventListener("click", () => office.copy(each.textContent));

document.querySelector("#save").addEventListener("click", () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["each\\n" + each.textContent], { type: "text/csv" }));
  link.download = "split.csv";
  link.click();
  URL.revokeObjectURL(link.href);
});
`,
};
