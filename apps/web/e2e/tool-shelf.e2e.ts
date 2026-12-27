import { readFile } from "node:fs/promises";
import {
  expect,
  test,
  type FrameLocator,
  type Locator,
  type Page,
  type Request,
} from "@playwright/test";
import {
  ideaSchema,
  pipelineSchema,
  projectSchema,
  shelfToolListSchema,
  taskSchema,
} from "@the-office/contracts";
import { addInstalledAppRead } from "./installed-apps.ts";
import { createTemporaryRepository } from "./temporary-repository.ts";
import { queryOfficeDatabase } from "./office-database.ts";
import { screenshotScenario } from "./task-screenshots.ts";
import { seedShelfTool, TIP_SPLITTER_FILES, type ToolFiles } from "./shelf-tool.ts";

// The Tool shelf (docs/spec/screens/tool-shelf.md) and the isolation of a tool's page
// (docs/spec/2.19-tool-shelf.md, "The page"), which only a real browser proves. Only an Agent makes
// a tool, so each is seeded; the chat that makes one is the service's tests'.
test.use({ colorScheme: "light" });

const uniqueName = (name: string): string => `${name} ${crypto.randomUUID().slice(0, 8)}`;

function toolPage(page: Page, name: string): FrameLocator {
  return page.frameLocator(`iframe[title="${name}"]`);
}

function button(page: Page | Locator, name: string | RegExp): Locator {
  return page.getByRole("button", { name, exact: true });
}

async function seedTipSplitter(name: string): Promise<string> {
  return seedShelfTool({
    name,
    whatItDoes: "Splits a restaurant bill between the people at the table.",
    icon: "calculator",
    colour: "teal",
    versions: [
      { changed: "Splits a bill between people.", files: TIP_SPLITTER_FILES },
      {
        changed: "Starts with a larger bill.",
        files: {
          ...TIP_SPLITTER_FILES,
          "index.html": TIP_SPLITTER_FILES["index.html"]!.replace('value="80"', 'value="120"'),
        },
      },
    ],
  });
}

test(
  "a tool opens from the shelf, and its files, drawn picture, download and copy work",
  { tag: "@smoke" },
  async ({ page, context }) => {
    const name = uniqueName("Tip splitter");
    const toolId = await seedTipSplitter(name);
    await page.goto("/tools");
    await page.getByRole("list", { name: "Tools" }).getByRole("link", { name }).click();
    await expect(page).toHaveURL(new RegExp(`/tools/${toolId}$`));

    const tool = toolPage(page, name);
    await expect(tool.locator("#each")).toHaveText("30.00");
    await tool.getByLabel("People").fill("3");
    await expect(tool.locator("#each")).toHaveText("40.00");
    await expect
      .poll(() =>
        tool.locator("#drawing").evaluate((image) => (image as HTMLImageElement).naturalWidth),
      )
      .toBe(300);
    const loadedFonts = tool
      .locator("body")
      .evaluate(async () => [...(await document.fonts.ready)].filter((f) => f.status === "loaded"));
    expect(await loadedFonts, "The Office's fonts, from office.css").not.toHaveLength(0);

    const saved = page.waitForEvent("download");
    await tool.getByRole("button", { name: "Save as CSV" }).click();
    const download = await saved;
    expect(download.suggestedFilename()).toBe("split.csv");
    expect(await readFile(await download.path(), "utf8")).toBe("each\n40.00");

    await context.grantPermissions(["clipboard-read"]);
    await tool.getByRole("button", { name: "Copy" }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("40.00");
  },
);

/** Tries, from the tool's own script, all a tool's page must not be able to do. */
const PROBE = `
const refused = {};
const attempt = async (what, trying) => {
  try {
    const answer = await trying();
    refused[what] = answer === undefined ? "done" : String(answer);
  } catch (error) {
    refused[what] = "refused";
  }
};
const loads = (tag, address) =>
  new Promise((resolve, reject) => {
    const element = document.createElement(tag);
    element.onload = () => resolve("done");
    element.onerror = () => reject(new Error("refused"));
    element.src = address;
    document.body.append(element);
  });
const office = new URL("/", location.href).href;

await attempt("call the API", () => fetch(office + "api/shelf-tools", { credentials: "include" }));
await attempt("call the API, unread", () =>
  fetch(office + "api/shelf-tools", { credentials: "include", mode: "no-cors" }));
await attempt("change by the API", () =>
  fetch(office + "api/ideas", { method: "POST", mode: "no-cors", body: "{}" }));
await attempt("call the API by XMLHttpRequest", () =>
  new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.onload = () => resolve("done");
    request.onerror = () => reject(new Error("refused"));
    request.open("GET", office + "api/shelf-tools");
    request.send();
  }));
await attempt("follow The Office's events", () =>
  new Promise((resolve, reject) => {
    const socket = new WebSocket(office.replace("http", "ws") + "api/events");
    socket.onopen = () => resolve("done");
    socket.onerror = () => reject(new Error("refused"));
  }));
await attempt("reach the internet", () => fetch("https://example.com/", { mode: "no-cors" }));
await attempt("load a picture of The Office's", () => loads("img", office + "favicon.svg"));
await attempt("load a script from elsewhere", () => loads("script", "https://example.com/a.js"));
await attempt("read the cookies", () => document.cookie);
await attempt("use localStorage", () => localStorage.length);
await attempt("use IndexedDB", () => indexedDB.open("probe"));
await attempt("read the page around it", () => parent.document.title);
await attempt("move the page around it", () => { top.location.href = "https://example.com/"; });
await attempt("open a window", () => {
  if (window.open("https://example.com/") === null) throw new Error("refused");
});
await attempt("run text as code", () => eval("1 + 1"));
const form = document.querySelector("form");
form.action = office + "api/ideas";
form.submit();

document.querySelector("#refused").textContent = JSON.stringify(refused);
`;

const PROBE_FILES: ToolFiles = {
  "tool.json": `{ "format": 1, "page": "index.html" }`,
  "index.html": `<!doctype html>
<title>Probe</title>
<form method="post"><input name="title" value="From a tool" /></form>
<pre id="refused"></pre>
<script type="module" src="probe.js"></script>`,
  "probe.js": PROBE,
};

test(
  "a tool's page can't use the user's sign-in, call The Office, reach out or touch the page around it",
  { tag: "@smoke" },
  async ({ page }) => {
    const name = uniqueName("Probe");
    const toolId = await seedShelfTool({
      name,
      whatItDoes: "Tries what no tool may do.",
      versions: [{ changed: "Tries it all.", files: PROBE_FILES }],
    });
    // What the tool's page asked for: what was answered, with the cookies the browser gave it, and
    // what was stopped.
    const answered: Promise<{ readonly path: string; readonly cookie: string | undefined }>[] = [];
    const stopped: (string | undefined)[] = [];
    const isTools = (request: Request): boolean => request.frame() !== page.mainFrame();
    page.on("response", (response) => {
      if (!isTools(response.request())) return;
      const path = new URL(response.url()).pathname;
      answered.push(
        response
          .request()
          .allHeaders()
          .then(({ cookie }) => ({ path, cookie })),
      );
    });
    page.on("requestfailed", (request) => {
      if (isTools(request)) stopped.push(request.failure()?.errorText);
    });
    await page.goto(`/tools/${toolId}`);

    const answers = toolPage(page, name).locator("#refused");
    await expect(answers).not.toBeEmpty();
    const outcomes = JSON.parse((await answers.textContent()) ?? "") as Record<string, string>;
    expect(Object.keys(outcomes)).toHaveLength(15);
    expect(Object.entries(outcomes).filter(([, outcome]) => outcome !== "refused")).toEqual([]);

    await expect(page).toHaveURL(new RegExp(`/tools/${toolId}$`));
    const requests = await Promise.all(answered);
    expect(requests.map(({ path }) => path.replace(/^\/tool-pages\/[^/]+\//, ""))).toEqual([
      "index.html",
      "probe.js",
    ]);
    expect(requests.find(({ path }) => path.endsWith("probe.js"))?.cookie).toBeUndefined();
    // Stopped by the page's own policy, before anything was sent.
    expect(new Set(stopped)).toEqual(new Set(["csp"]));
  },
);

for (const { where, address } of [
  { where: "another site", address: "https://example.com/" },
  { where: "The Office's own page", address: "/now" },
  { where: "The Office's API", address: "/api/shelf-tools" },
  { where: "itself again", address: "" },
]) {
  test(`a tool that goes to ${where} has left its page, and Reload opens it again`, async ({
    page,
  }) => {
    const name = uniqueName("Leaver");
    const toolId = await seedShelfTool({
      name,
      whatItDoes: "Leaves on a press.",
      versions: [
        {
          changed: "Leaves.",
          files: {
            "tool.json": `{ "format": 1, "page": "index.html" }`,
            "index.html": `<!doctype html><title>Leaver</title>
<button onclick="${address === "" ? "location.reload()" : `location.href = '${address}'`}">Leave</button>`,
          },
        },
      ],
    });
    await page.goto(`/tools/${toolId}`);
    const leave = toolPage(page, name).getByRole("button", { name: "Leave" });
    await leave.click();
    await expect(page.getByText("The tool left its page")).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);

    await button(page, "Reload").click();
    await expect(leave).toBeVisible();
  });
}

test("full screen keeps what was typed in the tool, and Esc leaves it", async ({ page }) => {
  const name = uniqueName("Tip splitter");
  await page.goto(`/tools/${await seedTipSplitter(name)}`);
  const people = toolPage(page, name).getByLabel("People");
  await people.fill("7");

  await button(page, "Full screen").click();
  await expect(page.getByRole("navigation").first()).toBeHidden();
  await expect(people).toHaveValue("7");
  const frame = await page.locator(`iframe[title="${name}"]`).boundingBox();
  const bar = await page.getByRole("group", { name: "Full screen" }).boundingBox();
  const window = page.viewportSize();
  expect(frame?.width).toBe(window?.width);
  expect((frame?.height ?? 0) + (bar?.height ?? 0)).toBe(window?.height);

  await expect(button(page, "Leave full screen")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("navigation").first()).toBeVisible();
  await expect(people).toHaveValue("7");
  await expect(button(page, "Full screen")).toBeFocused();
});

test(
  "the user goes back to an earlier version, and an open tool goes on until it is reloaded",
  { tag: "@smoke" },
  async ({ page, context }) => {
    const name = uniqueName("Tip splitter");
    const toolId = await seedTipSplitter(name);
    await page.goto(`/tools/${toolId}`);
    await expect(toolPage(page, name).getByLabel("Bill")).toHaveValue("120");

    const other = await context.newPage();
    await other.goto(`/tools/${toolId}`);
    await other.getByRole("tab", { name: "Versions" }).click();
    await expect(other).toHaveURL(/\/versions$/);
    const versions = other.getByRole("list", { name: "Versions" }).getByRole("listitem");
    await expect(versions).toHaveCount(2);
    const first = versions.filter({ hasText: "Splits a bill between people." });

    await button(first, "Files").click();
    const files = other.getByRole("dialog", { name: "Files of version 1" });
    await files.getByRole("button", { name: /^split\.js/ }).click();
    await expect(files.getByRole("region", { name: "split.js" })).toContainText(
      "export const split",
    );
    await other.keyboard.press("Escape");
    await expect(files).toBeHidden();

    await button(first, "Use this version").click();
    await button(other.getByRole("dialog"), "Use version 1").click();
    await expect(first.getByText("In use")).toBeVisible();

    const notice = page.getByRole("status").filter({ hasText: "Version 1 is ready." });
    await expect(notice).toContainText("You have version 2 open.");
    await expect(toolPage(page, name).getByLabel("Bill")).toHaveValue("120");
    await button(notice, "Reload").click();
    await expect(toolPage(page, name).getByLabel("Bill")).toHaveValue("80");
    await expect(notice).toBeHidden();
  },
);

test("the user renames a tool, gives it another icon, and switches it off and on", async ({
  page,
}) => {
  const name = uniqueName("Tip splitter");
  const renamed = uniqueName("Bill splitter");
  await page.goto(`/tools/${await seedTipSplitter(name)}`);

  await button(page, "More actions").click();
  await page.getByRole("menuitem", { name: "Name and icon" }).click();
  const dialog = page.getByRole("dialog", { name: "Name and icon" });
  await dialog.getByLabel("Name", { exact: true }).fill(renamed);
  await dialog
    .getByRole("group", { name: "Icon" })
    .getByRole("button", { name: "receipt" })
    .click();
  // Every icon and colour is drawn.
  for (const mark of await dialog.locator(".tool-mark-tiles button").all()) {
    await expect(
      mark.locator("svg").locator("path, circle, rect, line, polyline, polygon, ellipse").first(),
    ).toBeAttached();
  }
  await button(dialog, "Save").click();
  await expect(page.getByRole("heading", { level: 2, name: renamed })).toBeVisible();

  await button(page, "Switch off").click();
  await expect(page.getByText(`${renamed} is switched off`)).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
  await button(page, "Switch on").click();
  await expect(toolPage(page, renamed).locator("#each")).toHaveText("30.00");
});

test("a removed tool is restored from Removed tools, or deleted there for good", async ({
  page,
}) => {
  const name = uniqueName("Tip splitter");
  const toolId = await seedTipSplitter(name);
  const remove = async (): Promise<void> => {
    await page.goto(`/tools/${toolId}`);
    await button(page, "More actions").click();
    await page.getByRole("menuitem", { name: "Remove from the shelf" }).click();
    await button(page.getByRole("dialog", { name: `Remove ${name}?` }), "Remove").click();
    await expect(page).toHaveURL(/\/tools$/);
  };
  const removed = page
    .getByRole("list", { name: "Removed tools" })
    .getByRole("listitem")
    .filter({ hasText: name });

  await remove();
  await page.getByRole("link", { name: /^Removed tools \(/ }).click();
  await button(removed, "Restore").click();
  await expect(removed).toHaveCount(0);
  await page.goto(`/tools/${toolId}`);
  await expect(toolPage(page, name).locator("#each")).toHaveText("30.00");

  await remove();
  await page.goto(`/tools/${toolId}`);
  await expect(page.getByText("This tool isn't on the shelf any more.")).toBeVisible();
  await page.getByRole("link", { name: "Removed tools" }).click();
  await button(removed, "Delete for good").click();
  await button(
    page.getByRole("dialog", { name: `Delete ${name} for good?` }),
    "Delete for good",
  ).click();
  await expect(removed).toHaveCount(0);
  expect((await page.request.get(`/api/shelf-tools/${toolId}`)).status()).toBe(404);
});

/** A tool that keeps a list with The Office, and shows it as it changes anywhere. */
const KEEPER_FILES: ToolFiles = {
  "tool.json": `{ "format": 1, "page": "index.html" }`,
  "index.html": `<!doctype html>
<title>Keeper</title>
<script src="office.js"></script>
<label>Entry <input id="entry" /></label>
<button id="add" type="button">Add</button>
<output id="entries"></output>
<script type="module" src="keeper.js"></script>`,
  "keeper.js": `const entries = document.querySelector("#entries");
const show = async () => {
  entries.textContent = JSON.stringify((await office.data.get("entries")) ?? []);
};
document.querySelector("#add").addEventListener("click", async () => {
  const entry = document.querySelector("#entry").value;
  await office.data.change("entries", (before = []) => [...before, entry]);
  await show();
});
office.data.onChange(show);
await show();`,
};

test(
  "a tool's data is there on every device as it changes, and no other tool reads it",
  { tag: "@smoke" },
  async ({ page, context }) => {
    const name = uniqueName("Keeper");
    const keeper = {
      whatItDoes: "Keeps a list.",
      versions: [{ changed: "Keeps it.", files: KEEPER_FILES }],
    } as const;
    const toolId = await seedShelfTool({ name, ...keeper });
    const add = async (on: Page, entry: string): Promise<void> => {
      const tool = toolPage(on, name);
      await tool.getByLabel("Entry").fill(entry);
      await tool.getByRole("button", { name: "Add" }).click();
    };
    await page.goto(`/tools/${toolId}`);
    await expect(toolPage(page, name).locator("#entries")).toHaveText("[]");
    const other = await context.newPage();
    await other.goto(`/tools/${toolId}`);
    await expect(toolPage(other, name).locator("#entries")).toHaveText("[]");

    await add(page, "glass");
    await expect(toolPage(other, name).locator("#entries")).toHaveText('["glass"]');
    await add(other, "paper");
    await expect(toolPage(page, name).locator("#entries")).toHaveText('["glass","paper"]');

    await page.reload();
    await expect(toolPage(page, name).locator("#entries")).toHaveText('["glass","paper"]');

    const anothersName = uniqueName("Another keeper");
    await page.goto(`/tools/${await seedShelfTool({ name: anothersName, ...keeper })}`);
    await expect(toolPage(page, anothersName).locator("#entries")).toHaveText("[]");
  },
);

test(
  "a tool's requests never reach The Office or its workstation, nor the home network unasked",
  { tag: "@smoke" },
  async ({ page }) => {
    const name = uniqueName("Knocker");
    const toolId = await seedShelfTool({
      name,
      whatItDoes: "Tries addresses no tool may reach.",
      versions: [
        {
          changed: "Tries them.",
          files: {
            "tool.json": `{ "format": 1, "page": "index.html" }`,
            "index.html": `<!doctype html>
<title>Knocker</title>
<script src="office.js"></script>
<pre id="outcomes"></pre>
<script type="module" src="knock.js"></script>`,
            "knock.js": `const own = new URL("/api/shelf-tools", location.href).href;
const outcomes = [];
for (const address of [own, "http://127.0.0.1/", "http://localhost/", "http://[::1]/", "http://0.0.0.0/", "http://169.254.169.254/", "http://10.255.255.1/"]) {
  outcomes.push(await office.fetch(address).then(({ status }) => status, ({ code }) => code));
}
document.querySelector("#outcomes").textContent = outcomes.join(" ");`,
          },
        },
      ],
    });
    await page.goto(`/tools/${toolId}`);

    await expect(toolPage(page, name).locator("#outcomes")).toHaveText(
      [...Array.from({ length: 6 }, () => "address-refused"), "not-allowed"].join(" "),
    );
  },
);

function setOff(on: Page | Locator, access: string): Promise<void> {
  return on.getByRole("group", { name: access }).getByRole("tab", { name: "Off" }).click();
}

/** Ticks these in the picking open, a window or a step of the review, and saves. */
async function pickAndSave(page: Page, ...ticks: readonly string[]): Promise<void> {
  const picking = page.getByRole("dialog");
  for (const tick of ticks) await picking.locator(`input[value="${tick}"]`).check();
  await button(picking, "Save").click();
}

const READER_FILES: ToolFiles = {
  "tool.json": JSON.stringify({
    format: 1,
    page: "index.html",
    access: {
      "read-projects": "To list your Projects.",
      "read-stats": "To count what was done this week.",
    },
  }),
  "index.html": `<!doctype html>
<title>Reader</title>
<link rel="stylesheet" href="office.css" />
<script src="office.js"></script>
<button id="read">Read</button>
<pre id="outcomes"></pre>
<script type="module" src="reader.js"></script>`,
  "reader.js": `const outcomeOf = (reading) => reading.then(() => "read", ({ code }) => code);
document.querySelector("#read").addEventListener("click", async () => {
  const outcomes = [
    await outcomeOf(office.read.projects()),
    await outcomeOf(office.read.stats()),
    await outcomeOf(office.read.tasks()),
  ];
  document.querySelector("#outcomes").textContent = outcomes.join(" ");
});`,
};

test(
  "a tool reads only what the user allowed on its review, until they take it back",
  { tag: "@smoke" },
  async ({ page }) => {
    const name = uniqueName("Reader");
    const toolId = await seedShelfTool({
      name,
      whatItDoes: "Reads The Office.",
      versions: [{ changed: "Reads your Projects and Stats.", files: READER_FILES }],
      lastWaits: true,
    });
    await page.goto("/now");
    const waiting = page.getByText(`Version 1 of the tool ${name} waits for you`);
    await expect(waiting).toBeVisible();
    await page.goto(`/tools/${toolId}`);
    await expect(page.getByText("Version 1 waits for you", { exact: true })).toBeVisible();
    await button(page, "Review").click();

    const review = page.getByRole("dialog", { name: "Allow access" });
    await expect(review.getByText("To list your Projects.")).toBeVisible();
    await expect(review.getByRole("note")).toContainText(
      `${name} can send anything it reads anywhere on the internet.`,
    );
    await setOff(review, "Read Stats");
    await expect(review.getByText("1 row has nothing picked yet")).toBeVisible();
    await button(review, "Allow 1 and use version 1").click();
    await expect(review).toBeHidden();

    const outcomes = toolPage(page, name).locator("#outcomes");
    const read = () => toolPage(page, name).getByRole("button", { name: "Read" }).click();
    await read();
    await expect(outcomes).toHaveText("no-projects not-allowed not-allowed");

    await page.getByRole("tab", { name: "Access" }).click();
    await button(page, "Read Projects: In no Project yet").click();
    await pickAndSave(page, "every");
    await expect(button(page, "Read Projects: In every Project, later ones too")).toBeVisible();
    await page.getByRole("tab", { name: "Tool", exact: true }).click();
    await read();
    await expect(outcomes).toHaveText("read not-allowed not-allowed");

    await page.getByRole("tab", { name: "Access" }).click();
    await setOff(page, "Read Projects");
    await expect(page.getByText("It can send anything it reads")).toBeHidden();
    await page.getByRole("tab", { name: "Tool", exact: true }).click();
    await read();
    await expect(outcomes).toHaveText("not-allowed not-allowed not-allowed");
  },
);

const TAG_LIST_FILES: ToolFiles = {
  "tool.json": JSON.stringify({
    format: 1,
    page: "index.html",
    access: { "read-repository": "To list the tags." },
    sites: {},
  }),
  "index.html": `<!doctype html>
<title>Tags</title>
<script src="office.js"></script>
<label>Project <input id="project" /></label>
<button id="list">List</button>
<pre id="outcome"></pre>
<script type="module" src="tags.js"></script>`,
  "tags.js": `document.querySelector("#list").addEventListener("click", async () => {
  document.querySelector("#outcome").textContent = await office.repository
    .tags(document.querySelector("#project").value)
    .then(({ tags }) => tags.length + " tags", ({ code, message }) => code + ": " + message);
});`,
};

test(
  "a tool allowed to read repositories shows why one can't be read",
  { tag: "@full" },
  async ({ page }) => {
    const repository = await createTemporaryRepository();
    const projectId = await addProject(page, repository.path);
    const name = uniqueName("Tags");
    const toolId = await seedShelfTool({
      name,
      whatItDoes: "Lists a repository's tags.",
      versions: [{ changed: "Lists tags.", files: TAG_LIST_FILES }],
      lastWaits: true,
    });
    await page.goto(`/tools/${toolId}`);
    await button(page, "Review").click();
    const review = page.getByRole("dialog", { name: "Allow access" });
    await expect(review.getByText("Private things it reads")).toBeVisible();
    await button(review, "Allow 1 and use version 1").click();
    await expect(review).toBeHidden();

    await page.getByRole("tab", { name: "Access" }).click();
    await button(page, "Read repositories: In no Project yet").click();
    await pickAndSave(page, "every");
    await expect(button(page, "Read repositories: In every Project, later ones too")).toBeVisible();
    await screenshotScenario(page, "access-repositories");

    await page.getByRole("tab", { name: "Tool", exact: true }).click();
    const tool = toolPage(page, name);
    await tool.getByLabel("Project").fill(projectId);
    await tool.getByRole("button", { name: "List" }).click();
    await expect(tool.locator("#outcome")).toHaveText(
      "not-available: This Project's repository isn't on GitHub.",
    );
    await repository.remove();
  },
);

/** A Planner's Thread on the Task, of one message. */
async function seedThread(taskId: string, title: string, text: string): Promise<void> {
  const threadId = crypto.randomUUID();
  await queryOfficeDatabase(
    `insert into threads (id, home_kind, home_id, role_key, title, state, tokens, started_at)
     values ($1, 'task', $2, 'planner', $3, 'waiting', $4, now())`,
    [threadId, taskId, title, { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 }],
  );
  await queryOfficeDatabase(
    `insert into thread_messages (id, thread_id, body, at) values ($1, $2, $3, now())`,
    [crypto.randomUUID(), threadId, { roleKey: "planner", kind: "person", text }],
  );
}

const THREAD_LIST_FILES: ToolFiles = {
  "tool.json": JSON.stringify({
    format: 1,
    page: "index.html",
    access: {
      "read-threads": "To sum up what was said.",
      "read-attachments": "To list the reports.",
    },
    sites: {},
  }),
  "index.html": `<!doctype html>
<title>Digest</title>
<script src="office.js"></script>
<label>Task <input id="task" /></label>
<button id="read">Read</button>
<pre id="outcome"></pre>
<script type="module" src="digest.js"></script>`,
  "digest.js": `const told = (answer) => answer.then(JSON.stringify, ({ code }) => code);
document.querySelector("#read").addEventListener("click", async () => {
  const of = { kind: "task", id: document.querySelector("#task").value };
  document.querySelector("#outcome").textContent = [
    await told(office.threads.list(of).then(async (threads) => {
      const [first] = threads ?? [];
      return first ? office.threads.messages(first.id) : threads;
    })),
    await told(office.attachments.list(of).then((all) => all?.map(({ name }) => name) ?? null)),
  ].join(" ");
});`,
};

test(
  "a tool reads the Threads and Attachments of the Projects picked for each",
  { tag: "@full" },
  async ({ page }) => {
    const repository = await createTemporaryRepository();
    const projectId = await addProject(page, repository.path);
    const taskId = await addTaskWithLink(page, projectId, "Radar board");
    const name = uniqueName("Digest");
    const toolId = await seedShelfTool({
      name,
      whatItDoes: "Sums up what was said.",
      versions: [{ changed: "Sums it up.", files: THREAD_LIST_FILES }],
      lastWaits: true,
    });
    await page.goto(`/tools/${toolId}`);
    await button(page, "Review").click();
    const review = page.getByRole("dialog", { name: "Allow access" });
    await button(review, "Allow 2 and use version 1").click();
    await expect(review).toBeHidden();

    await page.getByRole("tab", { name: "Access" }).click();
    await button(page, "Read Attachments: In no Project yet").click();
    await pickAndSave(page, "every");
    await expect(button(page, "Read Attachments: In every Project, later ones too")).toBeVisible();
    await expect(button(page, "Read Threads: In no Project yet")).toBeVisible();
    await screenshotScenario(page, "access-threads-and-attachments");

    const openTool = page.getByRole("tab", { name: "Tool", exact: true });
    await openTool.click();
    const tool = toolPage(page, name);
    const read = tool.getByRole("button", { name: "Read" });
    await tool.getByLabel("Task").fill(taskId);
    await read.click();
    await expect(tool.locator("#outcome")).toHaveText('no-projects ["Radar board"]');

    await seedThread(taskId, "Which widget", "The blue one is enough.");
    await page.getByRole("tab", { name: "Access" }).click();
    await button(page, "Read Threads: In no Project yet").click();
    await pickAndSave(page, projectId);
    await openTool.click();
    await tool.getByLabel("Task").fill(taskId);
    await read.click();
    await expect(tool.locator("#outcome")).toContainText("The blue one is enough.");
    await repository.remove();
  },
);

const PRICE_LIST_FILES: ToolFiles = {
  "tool.json": JSON.stringify({
    format: 1,
    page: "index.html",
    access: { "reach-home-network": "To read the meter." },
    sites: { "prices.example.com": "To read your prices." },
    secrets: {
      "Prices key": {
        site: "prices.example.com",
        header: "Authorization",
        before: "Bearer ",
        why: "To read your prices.",
      },
      "Meter key": {
        site: "http://192.168.1.20:8123",
        header: "X-Key",
        why: "To read the meter.",
      },
    },
  }),
  "index.html": `<!doctype html>
<title>Price list</title>
<script src="office.js"></script>
<button id="read">Read the prices</button>
<pre id="outcome"></pre>
<script type="module" src="prices.js"></script>`,
  "prices.js": `const outcome = document.querySelector("#outcome");
document.querySelector("#read").addEventListener("click", async () => {
  outcome.textContent = await office
    .fetch("https://prices.example.com/today", { secret: "Prices key" })
    .then((answer) => answer.text(), ({ code }) => code);
});`,
};

test(
  "the user types a tool's secret on its Access tab, and the record says where it was used",
  { tag: "@full" },
  async ({ page }) => {
    const name = uniqueName("Price list");
    const toolId = await seedShelfTool({
      name,
      whatItDoes: "Shows today's prices.",
      versions: [{ changed: "Shows the prices.", files: PRICE_LIST_FILES }],
      sites: ["prices.example.com"],
      lastWaits: true,
    });
    const answers = await page.request.post("/api/e2e/internet", {
      data: {
        address: "https://prices.example.com/today",
        headers: { "content-type": "text/plain" },
        body: "bread 4.20",
      },
    });
    expect(answers.status(), await answers.text()).toBe(204);

    await page.goto(`/tools/${toolId}`);
    await button(page, "Review").click();
    const review = page.getByRole("dialog", { name: "Allow access" });
    const secrets = review.getByRole("heading", { name: "Its secrets" });
    await expect(review.getByText("Not set: you type it on its Access tab.")).toHaveCount(2);
    await screenshotScenario(page, "review-secrets", { inView: secrets });
    await button(review, "Use without it").click();
    await expect(review).toBeHidden();

    const tool = toolPage(page, name);
    await tool.getByRole("button", { name: "Read the prices" }).click();
    await expect(tool.locator("#outcome")).toHaveText("secret-not-set");

    await page.getByRole("tab", { name: "Access" }).click();
    const prices = page.getByRole("group", { name: "Prices key" });
    await expect(prices).toContainText("Not set");
    await button(page.getByRole("group", { name: "Meter key" }), "Set").click();
    const meterWindow = page.getByRole("dialog", { name: "Set Meter key" });
    await expect(meterWindow.getByText("It is sent without encryption")).toBeVisible();
    await screenshotScenario(page, "type-a-secret-over-http");
    await button(meterWindow, "Close").click();

    await button(prices, "Set").click();
    const typing = page.getByRole("dialog", { name: "Set Prices key" });
    await typing.getByLabel("Prices key").fill("pr1ces-k3y");
    await typing.getByLabel("Prices key").press("Enter");
    await expect(typing).toBeHidden();
    await expect(prices).toContainText("Set by ");
    await screenshotScenario(page, "access-secrets", { inView: prices });

    await page.getByRole("tab", { name: "Tool", exact: true }).click();
    await tool.getByRole("button", { name: "Read the prices" }).click();
    await expect(tool.locator("#outcome")).toHaveText("bread 4.20");
    await page.getByRole("tab", { name: "Record" }).click();
    await expect(
      page.getByRole("region", { name: "Used the secret Prices key for prices.example.com" }),
    ).toBeVisible();
    await screenshotScenario(page, "record-secret");
    await expect(page.locator("body")).not.toContainText("pr1ces-k3y");
  },
);

const APP_WATCH_FILES: ToolFiles = {
  "tool.json": JSON.stringify({
    format: 1,
    page: "index.html",
    access: {
      "read-installed-app-status": "To show whether your apps are well.",
      "read-installed-app-logs": "To show the last errors.",
    },
    sites: {},
  }),
  "index.html": `<!doctype html>
<title>App watch</title>
<script src="office.js"></script>
<label>App <input id="app" /></label>
<button id="status">Read the status</button>
<button id="logs">Read the logs</button>
<pre id="outcome"></pre>
<script type="module" src="watch.js"></script>`,
  "watch.js": `const outcome = document.querySelector("#outcome");
for (const reading of ["status", "logs"]) {
  document.querySelector("#" + reading).addEventListener("click", async () => {
    outcome.textContent = await office.installedApps[reading](document.querySelector("#app").value)
      .then((answer) => JSON.stringify(answer), ({ code, message }) => code + ": " + message);
  });
}`,
};

test(
  "a tool reads only the Installed apps picked, and the app's page names it",
  { tag: "@full" },
  async ({ page }) => {
    const repository = await createTemporaryRepository();
    const projectId = await addProject(page, repository.path);
    const appName = uniqueName("Home");
    const appId = await addInstalledAppRead(page.request, projectId, appName);
    const name = uniqueName("App watch");
    const toolId = await seedShelfTool({
      name,
      whatItDoes: "Shows whether your apps are well.",
      versions: [{ changed: "Shows your apps.", files: APP_WATCH_FILES }],
      lastWaits: true,
    });
    await page.goto(`/tools/${toolId}`);
    await button(page, "Review").click();
    const review = page.getByRole("dialog", { name: "Allow access" });
    await button(review, "Allow 2 and use version 1").click();
    await expect(review).toBeHidden();

    await page.getByRole("tab", { name: "Access" }).click();
    const statusRow = "Read the status of Installed apps";
    await button(page, `${statusRow}: No Installed app yet`).click();
    const picking = page.getByRole("dialog", { name: "Installed apps whose status it may read" });
    await expect(picking.getByText(appName).first()).toBeVisible();
    await screenshotScenario(page, "access-pick-installed-apps");
    await pickAndSave(page, appId);
    await expect(button(page, `${statusRow}: 1 Installed app`)).toBeVisible();
    await screenshotScenario(page, "access-installed-apps");

    await page.getByRole("tab", { name: "Tool", exact: true }).click();
    const tool = toolPage(page, name);
    const outcome = tool.locator("#outcome");
    await tool.getByLabel("App").fill(appId);
    await tool.getByRole("button", { name: "Read the status" }).click();
    await expect(outcome).toContainText('"health":"healthy"');
    await expect(outcome).toContainText('"readAt"');
    await expect(outcome).not.toContainText("set-up.lan");
    const first = await outcome.textContent();
    await tool.getByRole("button", { name: "Read the logs" }).click();
    await expect(outcome).toContainText("no-installed-apps");
    await tool.getByRole("button", { name: "Read the status" }).click();
    await expect(outcome).toHaveText(first ?? "");

    await page.goto(`/projects/${projectId}/installed-apps/${appId}`);
    const reader = page.getByRole("listitem").filter({ hasText: name });
    await expect(reader).toContainText("Status");
    await screenshotScenario(page, "installed-app-tools-reading", { inView: reader });
    await reader.getByRole("link", { name }).click();
    await expect(button(page, `${statusRow}: 1 Installed app`)).toBeVisible();
    await repository.remove();
  },
);

const TELLER_FILES: ToolFiles = {
  "tool.json": JSON.stringify({
    format: 1,
    page: "index.html",
    access: { "send-notifications": "To tell you of a new release." },
    background: {
      file: "background.js",
      schedule: {
        times: ["07:00"],
        weekdays: [1, 2, 3, 4, 5],
        why: "To look for new releases.",
      },
    },
  }),
  "index.html": `<!doctype html>
<title>Teller</title>
<script src="office.js"></script>
<button id="tell">Tell</button>
<pre id="outcome"></pre>
<script type="module" src="teller.js"></script>`,
  "teller.js": `document.querySelector("#tell").addEventListener("click", async () => {
  document.querySelector("#outcome").textContent = await office
    .notify("Node 26 is out.", { kind: "tool" })
    .then(() => "told", ({ code }) => code);
});`,
  "background.js": `office.on("schedule.due", () => office.notify("Nothing new."));`,
};

test("a tool the user allowed runs at its times and tells them things, until they mute it", async ({
  page,
}) => {
  const name = uniqueName("Teller");
  const toolId = await seedShelfTool({
    name,
    whatItDoes: "Tells you of new releases.",
    icon: "radar",
    colour: "teal",
    versions: [{ changed: "Tells of releases.", files: TELLER_FILES }],
    lastWaits: true,
  });
  await page.goto(`/tools/${toolId}`);
  await button(page, "Review").click();
  const review = page.getByRole("dialog", { name: "Allow access" });
  await expect(review.getByText("To tell you of a new release.")).toBeVisible();
  await button(review, "Allow 2 and use version 1").click();
  await expect(review).toBeHidden();
  await page.getByRole("tab", { name: "Access" }).click();
  await expect(page.getByText(/Next: .* at 07:00/)).toBeVisible();
  await page.getByRole("tab", { name: "Tool", exact: true }).click();

  const tell = async (): Promise<void> => {
    await toolPage(page, name).getByRole("button", { name: "Tell" }).click();
    await expect(toolPage(page, name).locator("#outcome")).toHaveText("told");
  };
  const toast = page.getByRole("status").filter({ hasText: `The tool ${name}` });
  await tell();
  await expect(toast).toContainText("Node 26 is out.");

  await page.goto("/now");
  const told = page.getByRole("article", { name: `The tool ${name}` });
  await told.getByText(`${name} · 1`).click();
  await told.getByRole("button", { name: "Node 26 is out." }).click();
  await expect(page).toHaveURL(new RegExp(`/tools/${toolId}$`));

  await tell();
  await button(toast, "Mute this tool").click();
  await expect(page.getByText(`${name} is muted for you.`)).toBeVisible();

  await page.goto("/account/notifications");
  await expect(button(page, `Unmute ${name}`)).toBeVisible();
  await button(page, `Unmute ${name}`).click();
  await expect(button(page, `Unmute ${name}`)).toBeHidden();
});

const TASK_MAKER_FILES: ToolFiles = {
  "tool.json": JSON.stringify({
    format: 1,
    page: "index.html",
    access: { "create-tasks": "To open a Task per library to update." },
  }),
  "index.html": `<!doctype html>
<title>Task maker</title>
<link rel="stylesheet" href="office.css" />
<script src="office.js"></script>
<label>Project <input id="project" /></label>
<label>Title <input id="title" /></label>
<button id="make">Make a Task</button>
<pre id="outcome"></pre>
<script type="module" src="maker.js"></script>`,
  "maker.js": `const valueOf = (id) => document.querySelector(id).value;
document.querySelector("#make").addEventListener("click", async () => {
  document.querySelector("#outcome").textContent = await office.create
    .task({
      project: valueOf("#project"),
      title: valueOf("#title"),
      description: "Version 7.2.4 was released.\\nSee https://example.com/releases",
      kind: "chore",
      tags: ["updates"],
    })
    .then((id) => id, ({ code }) => code);
});`,
};

/** A Task in Backlog with one link attached. */
async function addTaskWithLink(page: Page, projectId: string, linkName: string): Promise<string> {
  const created = await page.request.post("/api/tasks", {
    data: { title: uniqueName("Radar"), projectId, priority: "normal" },
  });
  expect(created.status(), await created.text()).toBe(201);
  const { id } = taskSchema.parse(await created.json());
  const link = await page.request.post(`/api/tasks/${id}/attachments/links`, {
    data: { name: linkName, url: "https://example.com/radar" },
  });
  expect(link.status()).toBe(201);
  return id;
}

/** A Project whose test command needs nothing installed, so its Script Stage passes anywhere. */
async function addProject(page: Page, path: string): Promise<string> {
  const added = await page.request.post("/api/projects", {
    data: {
      path,
      name: uniqueName("Libraries"),
      baseBranch: "main",
      mark: { label: "LB", colour: "teal" },
      installCommand: "",
      commands: [
        {
          key: "test",
          name: "Test",
          kind: "test",
          commandLine: "node --version",
          rerunCommandLine: "",
        },
      ],
      installInputs: [],
      publishingMode: "push-and-pull-request",
      defaultPipeline: "full",
    },
  });
  expect(added.status(), await added.text()).toBe(201);
  return projectSchema.parse(await added.json()).id;
}

/** A tool that names these sites; its page tells whether it has a peer connection, and opens links. */
const followerFiles = (sites: Readonly<Record<string, string>>): ToolFiles => ({
  "tool.json": JSON.stringify({
    format: 1,
    page: "index.html",
    access: { "read-stats": "To count what was done this week." },
    sites,
  }),
  "index.html": `<!doctype html>
<title>Follower</title>
<link rel="stylesheet" href="office.css" />
<script src="office.js"></script>
<button id="open">Open the release</button>
<pre id="outcomes"></pre>
<script>document.title = "ran";</script>
<script type="module" src="follower.js"></script>`,
  "follower.js": `document.querySelector("#open").addEventListener("click", () =>
  office.openLink("https://github.com/office/releases"));
const refused = await office.fetch("https://objects.example.com/list").catch(({ code }) => code);
document.querySelector("#outcomes").textContent =
  [document.title, typeof RTCPeerConnection, refused].join(" ");`,
});

test(
  "a tool that names its sites reaches no other, and a version that adds one waits for the user",
  { tag: "@smoke" },
  async ({ page }) => {
    const name = uniqueName("Follower");
    const npm = { "registry.npmjs.org": "To read each package's newest version." };
    const toolId = await seedShelfTool({
      name,
      whatItDoes: "Follows releases.",
      versions: [
        { changed: "Follows releases.", files: followerFiles(npm) },
        {
          changed: "Opens a release.",
          files: followerFiles({ ...npm, "github.com": "To open a release." }),
        },
      ],
      sites: Object.keys(npm),
      lastWaits: true,
    });
    await page.goto(`/tools/${toolId}`);
    const tool = toolPage(page, name);
    // The script written inside its page didn't run.
    await expect(tool.locator("#outcomes")).toHaveText("Follower undefined site-not-named");

    const press = () => tool.getByRole("button", { name: "Open the release" }).click();
    await press();
    const asked = page.getByRole("dialog", { name: `${name} opens a site it didn't name` });
    await expect(asked).toContainText("https://github.com/office/releases");
    await button(asked, "Don't open it").click();
    await expect(asked).toBeHidden();

    await button(page, "Review").click();
    const review = page.getByRole("dialog", { name: "Allow access" });
    await expect(review.getByRole("note")).toContainText(
      "to these 2 sites, and to no other: github.com and registry.npmjs.org.",
    );
    await review
      .getByRole("group", { name: "Send things to github.com" })
      .getByRole("tab", { name: "Off" })
      .click();
    await button(review, "Allow 1 and use version 2").click();
    await expect(review).toBeHidden();

    await page.getByRole("tab", { name: "Access" }).click();
    await expect(page.getByText("It can send things to this site, and to no other.")).toBeVisible();
    await expect(page.getByText("objects.example.com, once")).toBeVisible();
    await page
      .getByRole("group", { name: "Send things to github.com" })
      .getByRole("tab", { name: "Allowed" })
      .click();
    await expect(
      page.getByText("It can send things to these 2 sites, and to no other."),
    ).toBeVisible();
  },
);

test(
  "a tool asks before it creates a Task, and its record links the one the user allowed",
  { tag: "@smoke" },
  async ({ page }) => {
    const repository = await createTemporaryRepository();
    try {
      const project = await addProject(page, repository.path);
      const name = uniqueName("Task maker");
      const title = uniqueName("Update vite");
      const toolId = await seedShelfTool({
        name,
        whatItDoes: "Opens a Task per library to update.",
        versions: [{ changed: "Creates Tasks.", files: TASK_MAKER_FILES }],
        lastWaits: true,
      });
      await page.goto(`/tools/${toolId}?review=1`);
      const review = page.getByRole("dialog", { name: "Allow access" });
      await button(review, "Create Tasks: In no Project yet").click();
      await pickAndSave(page, project);
      await expect(button(review, "Create Tasks: In 1 Project")).toBeVisible();
      await button(review, "Allow 1 and use version 1").click();
      await expect(review).toBeHidden();

      const tool = toolPage(page, name);
      await tool.getByLabel("Project").fill(project);
      await tool.getByLabel("Title").fill(title);
      await tool.getByRole("button", { name: "Make a Task" }).click();
      const asks = page.getByRole("dialog", { name: `${name} asks to create a Task` });
      await expect(asks.getByRole("group", { name: "The tool's words" })).toContainText(title);
      await button(asks, "Create the Task").click();
      await expect(asks).toBeHidden();

      const outcome = tool.locator("#outcome");
      await expect(outcome).not.toBeEmpty();
      const taskId = (await outcome.textContent()) ?? "";
      await page.getByRole("tab", { name: "Record" }).click();
      await page.getByRole("link", { name: `Created the Task “${title}”` }).click();
      await expect(page).toHaveURL(new RegExp(`/tools/${toolId}/record/[0-9a-f-]+$`));
      const task = page.getByRole("link", { name: title, exact: true });
      await expect(task).toHaveAttribute("href", `/tasks/${taskId}`);
      await task.click();
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    } finally {
      await repository.remove();
    }
  },
);

const IDEA_WATCH_FILES: ToolFiles = {
  "tool.json": JSON.stringify({
    format: 1,
    page: "index.html",
    access: {
      "read-ideas": "To see each new Idea.",
      "create-ideas": "To note what goes with one.",
    },
    background: {
      file: "background.js",
      events: ["idea.captured"],
      why: "To look at each new Idea while it is closed.",
    },
  }),
  "index.html": `<!doctype html>
<title>Idea watch</title>
<link rel="stylesheet" href="office.css" />
<script src="office.js"></script>
<ul id="heard"></ul>
<script type="module" src="watch.js"></script>`,
  "idea-of.js": `export const ideaOf = async ({ record }) =>
  (await office.read.ideas()).find(({ id }) => id === record);`,
  "watch.js": `import { ideaOf } from "./idea-of.js";
office.on("idea.captured", async (event) => {
  const line = document.createElement("li");
  line.textContent = "Heard of " + (await ideaOf(event)).title;
  document.querySelector("#heard").append(line);
});`,
  "background.js": `import { ideaOf } from "./idea-of.js";
office.on("idea.captured", async (event) => {
  const idea = await ideaOf(event);
  if (!idea?.title.startsWith("Watched")) return;
  office.log("Looked at", idea.title);
  await office.create.idea({ title: "Goes with " + idea.title, notes: "Noted while closed." });
});`,
};

// Other tests' Ideas and Tasks reach a tool's background part too: one may start a run just before
// the test's own, whose event then waits 30 seconds for the next (spec 2.19, "Background limits").
const AFTER_ANOTHER_RUN = { timeout: 50_000 };
const BACKGROUND_TEST_MS = 120_000;

/** Waits until the tool's background run told of this record is done, and answers the run's id. */
async function backgroundRunDone(toolId: string, record: string): Promise<string> {
  const runsToldOfIt = () =>
    queryOfficeDatabase(
      `select id, state from shelf_tool_runs
       where tool_id = $1 and events @> jsonb_build_array(jsonb_build_object('record', $2::text))`,
      [toolId, record],
    );
  await expect
    .poll(runsToldOfIt, AFTER_ANOTHER_RUN)
    .toEqual([{ id: expect.any(String), state: "done" }]);
  const [run] = await runsToldOfIt();
  return String(run?.["id"]);
}

test(
  "a tool hears of a new Idea, open and in the background, where what it asks waits in Needs you",
  { tag: "@smoke" },
  async ({ page }) => {
    test.setTimeout(BACKGROUND_TEST_MS);
    const name = uniqueName("Idea watch");
    const title = uniqueName("Watched idea");
    const toolId = await seedShelfTool({
      name,
      whatItDoes: "Notes what goes with each new Idea.",
      icon: "radar",
      versions: [{ changed: "Watches Ideas.", files: IDEA_WATCH_FILES }],
      lastWaits: true,
    });
    await page.goto(`/tools/${toolId}?review=1`);
    const review = page.getByRole("dialog", { name: "Allow access" });
    await expect(review.getByText("To look at each new Idea while it is closed.")).toBeVisible();
    // The Idea it hears of and the one it captures are in no Project.
    await button(review, "Pick Projects for all rows").click();
    await pickAndSave(page, "office-wide");
    await button(review, "Allow 3 and use version 1").click();
    await expect(review).toBeHidden();
    await expect(toolPage(page, name).locator("#heard")).toBeAttached();

    const captured = await page.request.post("/api/ideas", {
      data: { title, notes: "", projectId: null },
    });
    expect(captured.status(), await captured.text()).toBe(201);
    const idea = ideaSchema.parse(await captured.json());
    await expect(toolPage(page, name).getByText(`Heard of ${title}`)).toBeVisible();

    await page.goto("/now");
    const asks = page.getByRole("article", { name: `The tool ${name} asks to capture an Idea` });
    await expect(asks).toContainText(`Goes with ${title}`, AFTER_ANOTHER_RUN);
    await button(asks, "Create the Idea").click();
    await expect(asks).toBeHidden();
    const made = await page.request.get("/api/ideas");
    expect(await made.text()).toContain(`Goes with ${title}`);

    const runId = await backgroundRunDone(toolId, idea.id);
    await page.goto(`/tools/${toolId}/record`);
    await page.locator(`a[href$="/record/${runId}"]`).click();
    await expect(page.getByText(`Looked at ${title}`)).toBeVisible();
  },
);

/** Makes the Task Ready on a Pipeline of one Script Stage, so no Agent is needed. */
async function makeReady(page: Page, projectId: string, taskId: string): Promise<void> {
  const send = async (method: "post" | "put", path: string, data?: unknown): Promise<string> => {
    const response = await page.request[method](path, { data });
    expect(response.ok(), `${path}: ${await response.text()}`).toBe(true);
    return response.text();
  };
  const pipeline = pipelineSchema.parse(
    JSON.parse(
      await send("post", "/api/pipelines", {
        name: uniqueName("Tests only"),
        description: "",
        stages: [{ kind: "script", key: "tests", name: "Tests", optional: false, command: "test" }],
      }),
    ),
  );
  // Nobody reports the Definition of Done here, and no user is asked about it.
  await send("put", `/api/projects/${projectId}/ask-when-not-reported-met`, { on: false });
  const task = `/api/tasks/${taskId}`;
  await send("put", `${task}/plan`, { plan: "Update it." });
  await send("put", `${task}/definition-of-done`, { definitionOfDone: ["It is updated."] });
  await send("post", `${task}/plan/confirm`);
  await send("post", `${task}/definition-of-done/confirm`);
  await send("put", `${task}/pipeline`, { pipelineId: pipeline.id });
  await send("post", `${task}/ready`);
}

const TASK_KEEPER_FILES: ToolFiles = {
  "tool.json": JSON.stringify({
    format: 1,
    page: "index.html",
    access: {
      "read-tasks": "To see the update Tasks.",
      "change-work": "To name the newest release in each update Task.",
      "start-tasks": "To start an update once it is Ready.",
    },
  }),
  "index.html": `<!doctype html>
<title>Task keeper</title>
<link rel="stylesheet" href="office.css" />
<script src="office.js"></script>
<label>Task <input id="task" /></label>
<button id="change">Change</button>
<button id="drop">Drop</button>
<button id="start">Start</button>
<pre id="outcome"></pre>
<script type="module" src="keeper.js"></script>`,
  "keeper.js": `const press = (id, act) =>
  document.querySelector(id).addEventListener("click", async () => {
    const outcome = document.querySelector("#outcome");
    outcome.textContent = "";
    outcome.textContent = await act(document.querySelector("#task").value)
      .then((made) => id + " " + made, ({ code }) => id + " " + code);
  });
press("#change", async (id) => {
  const task = await office.read.task(id);
  return office.change.task(task, {
    title: task.title + " to 7.2.5",
    description: "vite 7.2.5 was released on 23 December 2026.\\nIt fixes a slow start on Linux.",
    priority: "high",
    tags: ["updates", "web"],
  });
});
press("#drop", (id) => office.change.dropTask(id));
press("#start", (id) => office.start(id));`,
};

test("a tool asks before it changes, drops and starts Tasks, and its record keeps each", async ({
  page,
}) => {
  const repository = await createTemporaryRepository();
  try {
    const project = await addProject(page, repository.path);
    const addTask = async (title: string): Promise<string> => {
      const created = await page.request.post("/api/tasks", {
        data: { title, projectId: project, priority: "normal" },
      });
      expect(created.status(), await created.text()).toBe(201);
      return taskSchema.parse(await created.json()).id;
    };
    const readTask = async (id: string) =>
      taskSchema.parse(await (await page.request.get(`/api/tasks/${id}`)).json());
    const title = uniqueName("Update vite");
    const [changed, dropped, started] = [
      await addTask(title),
      await addTask(uniqueName("Update grafana")),
      await addTask(uniqueName("Update nest")),
    ];
    await makeReady(page, project, started);

    const name = uniqueName("Task keeper");
    const toolId = await seedShelfTool({
      name,
      whatItDoes: "Keeps the update Tasks current.",
      icon: "radar",
      versions: [{ changed: "Changes and starts Tasks.", files: TASK_KEEPER_FILES }],
      lastWaits: true,
    });
    await page.goto(`/tools/${toolId}?review=1`);
    const review = page.getByRole("dialog", { name: "Allow access" });
    await expect(review.getByLabel("Daily token limit")).toHaveValue("200,000");
    await button(review, "Pick Projects for all rows").click();
    await pickAndSave(page, project);
    await button(review, "Allow 3 and use version 1").click();
    await expect(review).toBeHidden();

    // A toast lies over the windows' buttons on a phone, so each goes once it is read.
    const readToast = async (words: string): Promise<void> => {
      const toast = page.getByRole("status").filter({ hasText: words });
      await button(toast, "Dismiss").click();
      await expect(toast).toBeHidden();
    };
    await readToast(`${name} opens as version 1 now.`);
    const tool = toolPage(page, name);
    const outcome = tool.locator("#outcome");
    await tool.getByLabel("Task").fill(changed);
    await button(tool.locator("body"), "Change").click();
    const asksToChange = page.getByRole("dialog", { name: `${name} asks to change a Task` });
    await expect(asksToChange.getByRole("group", { name: "Title" })).toContainText(
      `${title} to 7.2.5`,
    );
    await expect(button(asksToChange, "Change it")).toBeEnabled();
    await screenshotScenario(page, "tool-asks-to-change");
    await button(asksToChange, "Change it").click();
    await readToast("The Task was changed.");
    await expect(outcome).toHaveText(`#change ${changed}`);
    expect(await readTask(changed)).toMatchObject({
      title: `${title} to 7.2.5`,
      priority: "high",
      tags: ["updates", "web"],
    });

    await tool.getByLabel("Task").fill(dropped);
    await button(tool.locator("body"), "Drop").click();
    const asksToDrop = page.getByRole("dialog", { name: `${name} asks to drop a Task` });
    await expect(button(asksToDrop, "Drop it")).toBeEnabled();
    await screenshotScenario(page, "tool-asks-to-drop");
    await button(asksToDrop, "Don't drop it").click();
    await expect(outcome).toHaveText("#drop asked-and-declined");
    expect((await readTask(dropped)).state).toBe("backlog");

    await tool.getByLabel("Task").fill(started);
    await button(tool.locator("body"), "Start").click();
    const asksToStart = page.getByRole("dialog", { name: `${name} asks to start a Task` });
    await expect(asksToStart).toContainText("Tests only");
    await expect(asksToStart).toContainText("Its tokens count toward the tool's 200,000 a day.");
    await expect(button(asksToStart, "Start it")).toBeEnabled();
    await screenshotScenario(page, "tool-asks-to-start");
    await button(asksToStart, "Start it").click();
    await readToast("The Task was started, or waits in the queue.");
    await expect(outcome).toHaveText(`#start ${started}`);

    await page.getByRole("tab", { name: "Record" }).click();
    await expect(page.getByRole("link", { name: /^Started the Task/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Asked to drop the Task/ })).toBeVisible();
    await page.getByRole("link", { name: `Changed the Task “${title}”` }).click();
    await expect(page.getByRole("group", { name: "Priority" })).toContainText("High");
    await screenshotScenario(page, "tool-record-change");
  } finally {
    await repository.remove();
  }
});

/** Adds the example to the shelf and opens its review; one an earlier try left goes first. */
async function addExample(page: Page, name: string): Promise<Locator> {
  await removeExample(page, name);
  await page.goto("/tools");
  const example = page
    .getByRole("list", { name: "Examples" })
    .getByRole("listitem")
    .filter({ hasText: name });
  await button(example, "Add to the shelf").click();
  const review = page.getByRole("dialog", { name: "Allow access" });
  await expect(review).toBeVisible();
  return review;
}

async function removeExample(page: Page, name: string): Promise<void> {
  const { tools } = shelfToolListSchema.parse(
    await (await page.request.get("/api/shelf-tools")).json(),
  );
  const left = tools.find((tool) => tool.name === name);
  if (!left) return;
  await page.goto(`/tools/${left.id}`);
  await button(page, "More actions").click();
  await page.getByRole("menuitem", { name: "Remove from the shelf" }).click();
  await button(page.getByRole("dialog", { name: `Remove ${name}?` }), "Remove").click();
  await expect(page).toHaveURL(/\/tools$/);
}

/** Taken again in Dark once opened in it, as an open tool keeps the Palette it was opened with. */
async function screenshotExample(page: Page, name: string): Promise<void> {
  await screenshotScenario(page, name);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(page.frameLocator("iframe").getByRole("button").first()).toBeVisible();
  await screenshotScenario(page, `${name}-opened-in-dark`);
  await page.reload();
}

const openToolId = (page: Page): string => /\/tools\/([^/?]+)/.exec(page.url())?.[1] ?? "";

/** Picks the Installed app on a row of the review. */
async function pickInstalledApp(
  page: Page,
  review: Locator,
  row: string,
  appId: string,
): Promise<void> {
  await button(review, `${row}: No Installed app yet`).click();
  await pickAndSave(page, appId);
  await expect(button(review, `${row}: 1 Installed app`)).toBeVisible();
}

test(
  "App watch, added from Examples, makes one Bug Task of an error in an app's log and opens it",
  { tag: "@smoke" },
  async ({ page }) => {
    const repository = await createTemporaryRepository();
    try {
      const projectId = await addProject(page, repository.path);
      const appName = uniqueName("Home");
      const appId = await addInstalledAppRead(
        page.request,
        projectId,
        appName,
        "print-the-log with-an-error",
      );
      const review = await addExample(page, "App watch");
      await button(review, "Create Tasks: In no Project yet").click();
      await pickAndSave(page, projectId);
      await pickInstalledApp(page, review, "Read the status of Installed apps", appId);
      await pickInstalledApp(page, review, "Read the logs of Installed apps", appId);
      await button(review, /^Allow \d+ and use version 1$/).click();
      await expect(review).toBeHidden();

      const watch = toolPage(page, "App watch");
      const card = watch.getByRole("region", { name: appName });
      await expect(card.getByText("Not checked yet.")).toBeVisible();
      const checkNow = watch.getByRole("button", { name: "Check now" });
      await checkNow.click();
      const asks = page.getByRole("dialog", { name: "App watch asks to create a Task" });
      const title = `${appName}: ERROR Can't reach the sensor hub`;
      await expect(asks.getByRole("group", { name: "The tool's words" })).toContainText(title);
      await button(asks, "Create the Task").click();
      await expect(asks).toBeHidden();
      await expect(card.getByText(/^Healthy · version 1\.4\.2 · checked /)).toBeVisible();
      const openTask = card.getByRole("button", { name: /^Open the Task: / });
      await expect(openTask).toBeVisible();
      await screenshotExample(page, "app-watch");

      // The same error again is the same problem, which has its Task.
      await expect(checkNow).toBeEnabled();
      await checkNow.click();
      await expect(watch.getByText("Checking…")).toBeHidden();
      await expect(checkNow).toBeEnabled();
      await expect(asks).toBeHidden();
      const made = await queryOfficeDatabase("select kind from tasks where project_id = $1", [
        projectId,
      ]);
      expect(made).toEqual([{ kind: "bug" }]);

      await openTask.click();
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await removeExample(page, "App watch");
    } finally {
      await repository.remove();
    }
  },
);

/** A release as Release radar saves it. */
const savedRelease = (version: string, publishedAt: string) => ({
  tag: `v${version}`,
  publishedAt,
  address: `https://github.com/acme/widget/releases/tag/v${version}`,
});

test("Release radar, added from Examples, follows a picked Project and lets the user tick a release off", async ({
  page,
}) => {
  const repository = await createTemporaryRepository();
  try {
    const projectId = await addProject(page, repository.path);
    const { name: projectName } = projectSchema.parse(
      await (await page.request.get(`/api/projects/${projectId}`)).json(),
    );
    const appName = uniqueName("Home");
    const appId = await addInstalledAppRead(page.request, projectId, appName);
    const review = await addExample(page, "Release radar");
    await button(review, "Pick Projects for all rows").click();
    await pickAndSave(page, projectId);
    await pickInstalledApp(page, review, "Read the status of Installed apps", appId);
    await button(review, /^Allow \d+ and use version 1$/).click();
    await expect(review).toBeHidden();

    // The Project's repository isn't on GitHub, so it can't be followed.
    const radar = toolPage(page, "Release radar");
    await expect(radar.getByText("You follow no Project yet.")).toBeVisible();
    await radar.getByLabel("Project").selectOption({ label: projectName });
    await radar.getByRole("button", { name: "Follow", exact: true }).click();
    await expect(radar.getByRole("status")).toHaveText(
      "This Project's repository isn't on GitHub.",
    );
    await expect(radar.getByText("You follow no Project yet.")).toBeVisible();

    // As a night's look leaves it: followed since 1.4.1, with 1.4.2 and 1.5.0 released since.
    const first = "2026-10-01T08:00:00Z";
    await seedToolValue(openToolId(page), `project/${projectId}`, {
      name: projectName,
      since: first,
      looked: "2026-11-01T08:00:00Z",
      told: "2026-12-01T08:00:00Z",
    });
    await seedToolValue(openToolId(page), `releases/${projectId}`, {
      readAt: new Date().toISOString(),
      releases: [
        savedRelease("1.5.0", "2026-12-01T08:00:00Z"),
        savedRelease("1.4.2", "2026-11-01T08:00:00Z"),
        savedRelease("1.4.1", first),
      ],
    });
    await page.reload();
    const card = radar.getByRole("region", { name: projectName });
    await expect(card.getByText(`${appName} (Production) runs 1.4.2`)).toBeVisible();
    await expect(card.getByRole("listitem")).toHaveCount(2);
    const newest = card.getByRole("listitem").filter({ hasText: "1.5.0" });
    await expect(newest.getByText("New", { exact: true })).toBeVisible();
    await card.getByRole("button", { name: "Tick off: 1.4.2" }).click();
    await expect(card.getByRole("listitem")).toHaveCount(1);
    await card.getByText("Ticked off (1)").click();
    await expect(card.getByText(/^Ticked off on /)).toBeVisible();
    await screenshotExample(page, "release-radar");
    // Reopened for the screenshots, it is folded again.
    await card.getByText("Ticked off (1)").click();
    await card.getByRole("button", { name: "Put back: 1.4.2" }).click();
    await expect(card.getByText("Ticked off (1)")).toBeHidden();
    await expect(card.getByRole("listitem")).toHaveCount(2);

    await radar.getByRole("button", { name: `Unfollow ${projectName}` }).click();
    await expect(radar.getByText("You follow no Project yet.")).toBeVisible();
    await removeExample(page, "Release radar");
  } finally {
    await repository.remove();
  }
});

/** Saves a value of the tool as its page would; a page open meanwhile isn't told. */
async function seedToolValue(toolId: string, name: string, value: unknown): Promise<void> {
  const json = JSON.stringify(value);
  await queryOfficeDatabase(
    `insert into shelf_tool_values (tool_id, name, json, bytes, revision)
     values ($1, $2, $3, $4, 1)`,
    [toolId, name, json, Buffer.byteLength(json)],
  );
}

test("Morning report, added from Examples, says why no report can be made and lists those there are", async ({
  page,
}) => {
  const repository = await createTemporaryRepository();
  try {
    const projectId = await addProject(page, repository.path);
    const review = await addExample(page, "Morning report");
    await button(review, "Pick Projects for all rows").click();
    await pickAndSave(page, projectId);
    await button(review, /^Allow \d+ and use version 1$/).click();
    await expect(review).toBeHidden();

    const report = toolPage(page, "Morning report");
    await expect(report.getByText("No report yet.")).toBeVisible();
    await expect(report.getByLabel("Who sums it up")).toHaveText("Nobody can be asked now");
    await report.getByRole("button", { name: "Make yesterday's report now" }).click();
    await expect(report.getByRole("listitem")).toContainText(
      "No Task was created, Done or Dropped.",
    );

    await seedToolValue(openToolId(page), "report/2026-12-01", {
      state: "ready",
      path: "2026-12-01.md",
    });
    await seedToolValue(openToolId(page), "report/2026-12-02", {
      state: "not-asked",
      problem: "The person couldn't answer.",
    });
    await page.reload();
    await expect(report.getByRole("listitem")).toHaveCount(3);
    await expect(report.getByRole("button", { name: /^Open: / })).toBeVisible();
    await expect(report.getByRole("button", { name: /^Ask again: / })).toBeVisible();
    await screenshotExample(page, "morning-report");
    await removeExample(page, "Morning report");
  } finally {
    await repository.remove();
  }
});
