import assert from "node:assert/strict";
import { test } from "node:test";
import {
  GENERATED_MARKER,
  HANDWRITTEN_CHARACTER_CAP,
  HANDWRITTEN_LINE_CAP,
  filesText,
  generatedPart,
  handwrittenProblems,
  mapText,
} from "./module-map.ts";

const files = [
  {
    path: "domain/gate.ts",
    text: "export class GateReached extends DomainEvent {}\nexport function afterGate() {}",
  },
  { path: "domain/gate.test.ts", text: "" },
  { path: "index.ts", text: "export { GateService } from './application/gate-service';" },
  {
    path: "adapters/postgres/runs.schema.ts",
    text: 'export const runs = pgTable("stage_runs", {});',
  },
  { path: "application/gate-service.ts", text: "export class GateService {}" },
];

const usedBy = [
  { folder: "apps/service/src", names: ["GateService"] },
  { folder: "apps/service/src/modules/work", names: [] },
];

test("the generated part lists the entry, who imports it, events and tables, and links to the file list", () => {
  assert.equal(
    generatedPart(files, usedBy),
    [
      "## Public entry (`index.ts`)",
      "",
      "GateService",
      "",
      "## Used by",
      "",
      "Imports only, tests left out: not links made while the app runs (domain events, ports bound in `app.module.ts`).",
      "",
      "- `apps/service/src`: GateService",
      "- `apps/service/src/modules/work`",
      "",
      "## Domain events",
      "",
      "- `domain/gate.ts`: GateReached",
      "",
      "## Tables",
      "",
      "- `adapters/postgres/runs.schema.ts`: stage_runs",
      "",
      "## Files",
      "",
      "[FILES.md](FILES.md) lists every file with what it exports.",
      "",
    ].join("\n"),
  );
});

test("a folder no other part imports says so", () => {
  assert.match(generatedPart(files, []), /\n\nNo other part imports it\.\n\n## Domain events/);
});

test("the file list has each folder's files with what they export, then its tests", () => {
  assert.equal(
    filesText("apps/service/src/modules/pipelines", files),
    [
      "# Files of `apps/service/src/modules/pipelines`",
      "",
      "Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).",
      "",
      "## adapters/postgres/",
      "",
      "- `runs.schema.ts`: runs",
      "",
      "## application/",
      "",
      "- `gate-service.ts`: GateService",
      "",
      "## domain/",
      "",
      "- `gate.ts`: GateReached, afterGate",
      "- Tests: gate.test.ts",
      "",
    ].join("\n"),
  );
});

test("the handwritten part is kept and the generated part replaced", () => {
  const existing = `# Pipelines\n\nTraps written by hand.\n\n${GENERATED_MARKER}\n\nstale`;
  const text = mapText("Pipelines", existing, files, usedBy);

  assert.ok(
    text.startsWith(
      `# Pipelines\n\nTraps written by hand.\n\n${GENERATED_MARKER}\n\n## Public entry`,
    ),
  );
  assert.ok(!text.includes("stale"));
});

test("a new map starts with its title and a note of what to write by hand", () => {
  assert.match(
    mapText("Work: module map", undefined, files, usedBy),
    /^# Work: module map\n\nWhat this part owns/,
  );
});

test("a handwritten part within its caps has no problems, whatever the generated part holds", () => {
  const generated = "x".repeat(HANDWRITTEN_CHARACTER_CAP * 2);
  assert.deepEqual(
    handwrittenProblems(`# Work\n\n## Traps\n\n- One trap.\n\n${GENERATED_MARKER}\n\n${generated}`),
    [],
  );
});

test("a handwritten part over the character cap is refused with its size", () => {
  const handwritten = Array.from({ length: 40 }, () => `- ${"a".repeat(300)}`).join("\n");
  assert.deepEqual(handwrittenProblems(`${handwritten}\n\n${GENERATED_MARKER}\n`), [
    `its handwritten part is ${handwritten.length} characters, over ${HANDWRITTEN_CHARACTER_CAP}`,
  ]);
});

test("each handwritten line over the line cap is refused by its number", () => {
  const long = `- ${"b".repeat(HANDWRITTEN_LINE_CAP)}`;
  assert.deepEqual(
    handwrittenProblems(`# Work\n\n${long}\n- short\n${long}\n\n${GENERATED_MARKER}\n`),
    [
      `line 3 is ${long.length} characters, over ${HANDWRITTEN_LINE_CAP}`,
      `line 5 is ${long.length} characters, over ${HANDWRITTEN_LINE_CAP}`,
    ],
  );
});
