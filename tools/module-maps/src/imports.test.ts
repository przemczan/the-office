import assert from "node:assert/strict";
import { test } from "node:test";
import { EVERYTHING, importsOf } from "./imports.ts";

test("static imports and re-exports give the names as the imported file exports them", () => {
  const source = [
    'import { Gate, type Walk, Run as StageRun } from "./gate.js";',
    'import type { Stage } from "./stage.js";',
    "import {",
    "  Board,",
    "  TaskPage,",
    '} from "./work.tsx";',
    'import page, { title } from "./page.js";',
    'import * as words from "./words.js";',
    'export { Flow, Route as FlowRoute } from "./flow.js";',
    'export type { Key } from "./key.js";',
    'export * from "./events.js";',
    'import "./work.css";',
  ].join("\n");

  assert.deepEqual(importsOf(source), [
    { specifier: "./gate.js", names: ["Gate", "Walk", "Run"] },
    { specifier: "./stage.js", names: ["Stage"] },
    { specifier: "./work.tsx", names: ["Board", "TaskPage"] },
    { specifier: "./page.js", names: ["page", "title"] },
    { specifier: "./words.js", names: [EVERYTHING] },
    { specifier: "./flow.js", names: ["Flow", "Route"] },
    { specifier: "./key.js", names: ["Key"] },
    { specifier: "./events.js", names: [EVERYTHING] },
    { specifier: "./work.css", names: [] },
  ]);
});

test("dynamic imports and import types give the names taken from them", () => {
  const source = [
    'const { Schedule, Clock: TestClock } = await import("./schedule.js");',
    'void import("./page.js").then(({ Page }) => Page);',
    'const scorer = (await import("./scorer.js")).scorer;',
    'let gate: import("./gate.js").Gate;',
    'const all = await import("./all.js");',
  ].join("\n");

  assert.deepEqual(importsOf(source), [
    { specifier: "./schedule.js", names: ["Schedule", "Clock"] },
    { specifier: "./page.js", names: ["Page"] },
    { specifier: "./scorer.js", names: ["scorer"] },
    { specifier: "./gate.js", names: ["Gate"] },
    { specifier: "./all.js", names: [EVERYTHING] },
  ]);
});

test("an import in a comment and an export of the file's own import nothing", () => {
  const source = [
    '// import { Gate } from "./gate.js";',
    "/**",
    ' * See import("./stage.js").',
    " */",
    "export const from = 1;",
    "export { from as start };",
  ].join("\n");

  assert.deepEqual(importsOf(source), []);
});
