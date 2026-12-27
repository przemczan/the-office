import { z } from "zod";
import { LOG_LINE_LENGTH } from "../../domain/background-limits.js";
import { BACKGROUND_OFFICE_JS, OFFICE_JS } from "../../domain/office-js.js";
import type { BackgroundProgram } from "../../ports/background-containers.js";

// What runs inside a background run's container, and the lines it and The Office send each other,
// one JSON message each. The tool's code runs in the same process, so it may write any line itself:
// that gives it nothing, as every line is checked as the tool's own.

/** The most of an error's stack that is read. */
const STACK_LENGTH = 10_000;

/** Has a run's dates be on the office's clock, as its schedule is: a container's own clock is UTC. */
export function officeClock(): { readonly TZ: string } {
  return { TZ: Intl.DateTimeFormat().resolvedOptions().timeZone };
}

/** What `node -e` starts with: everything else comes in over its standard input. */
export const BOOTSTRAP = `const lines = require("node:readline").createInterface({ input: process.stdin });
lines.once("line", (line) => {
  const start = JSON.parse(line);
  new Function("require", "importFile", "lines", "start", start.runner)(require, (url) => import(url), lines, start);
});`;

/**
 * Lays the tool's files out in the working folder, gives the code \`office\`, runs its file, then
 * gives it each event in turn. The run ends as Node finds nothing left to do: standard input holds
 * it open only while a call waits for its answer.
 */
const RUNNER = `
const { spawnSync } = require("node:child_process");
const { mkdirSync, writeFileSync } = require("node:fs");
const { dirname, join } = require("node:path");
const { pathToFileURL } = require("node:url");
const { format } = require("node:util");

const write = process.stdout.write.bind(process.stdout);
// A line of its own even after text the tool wrote itself.
const say = (message) => write("\\n" + JSON.stringify(message) + "\\n");

// Node keeps the place of a syntax error in a module out of its stack, and only its check tells it.
const syntaxPlaces = () =>
  start.files
    .filter(({ path }) => /\\.[cm]?js$/.test(path))
    .map(({ path }) => spawnSync(process.execPath, ["--check", join(folder, path)]).stderr)
    .join("\\n");

const folder = join(process.cwd(), "files");
const fail = (error) => {
  const isError = error instanceof Error;
  say({
    failed: {
      message: String(isError ? error.message : error).slice(0, ${LOG_LINE_LENGTH}),
      stack: ((error instanceof SyntaxError ? syntaxPlaces() : "") + (isError ? String(error.stack) : "")).slice(0, ${STACK_LENGTH}),
    },
  });
  process.exit(1);
};
process.on("uncaughtException", fail);
process.on("unhandledRejection", fail);

let waiting = 0;
const port = {
  postMessage: (message) => {
    waiting += 1;
    process.stdin.ref();
    say(message);
  },
  log: (words) => say({ log: format(...words).slice(0, ${LOG_LINE_LENGTH}) }),
};
lines.on("line", (line) => {
  waiting -= 1;
  if (waiting === 0) process.stdin.unref();
  port.onmessage({ data: JSON.parse(line) });
});
process.stdin.unref();

for (const name of ["log", "info", "warn", "error", "debug"]) {
  console[name] = (...words) => port.log(words);
}
new Function("officePort", start.office)(port);

for (const { path, content } of start.files) {
  const file = join(folder, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(content, "base64"));
}
writeFileSync(join(process.cwd(), "package.json"), '{"type":"module"}');

let finished = false;
process.on("beforeExit", () => {
  if (!finished) fail(new Error("The background part waits for something that never comes."));
  say({ done: true });
  process.exit(0);
});

say({ ready: true });
(async () => {
  await importFile(pathToFileURL(join(folder, start.file)).href);
  for (const event of start.events) await port.onmessage({ data: { event } });
  finished = true;
})().catch(fail);
`;

/** The first line The Office sends: the runner itself, the tool's files and its events. */
export function startMessage({ files, file, events }: BackgroundProgram): string {
  const encoded = files.map(({ path, content }) => ({
    path,
    content: Buffer.from(content).toString("base64"),
  }));
  // A script the page shares may import office.js; there it does nothing, as office is set already.
  const officeJs = { path: "office.js", content: Buffer.from(OFFICE_JS).toString("base64") };
  return JSON.stringify({
    runner: RUNNER,
    office: BACKGROUND_OFFICE_JS,
    files: [...encoded, officeJs],
    file,
    events,
  });
}

const runnerMessageSchema = z.union([
  z.object({ ready: z.literal(true) }),
  z.object({ id: z.int().positive(), call: z.unknown() }),
  z.object({ log: z.string() }),
  z.object({ done: z.literal(true) }),
  z.object({ failed: z.object({ message: z.string(), stack: z.string() }) }),
]);
export type RunnerMessage = z.infer<typeof runnerMessageSchema>;

/** The message in a line; undefined for one that is none, such as text the tool wrote itself. */
export function runnerMessage(line: string): RunnerMessage | undefined {
  try {
    return runnerMessageSchema.safeParse(JSON.parse(line)).data;
  } catch {
    return undefined;
  }
}

/**
 * The tool's file and line an error's stack names first, where it names one of `paths`. Cut here
 * too, as the tool may write the line itself, and the search's time grows with the square of it.
 */
export function placeIn(
  stack: string,
  paths: readonly string[],
): { readonly file: string | null; readonly line: number | null } {
  for (const [, file, line] of stack
    .slice(0, STACK_LENGTH)
    .matchAll(/\/files\/([^\s:()]+):(\d{1,7})/g)) {
    if (file !== undefined && paths.includes(file)) return { file, line: Number(line) };
  }
  return { file: null, line: null };
}
