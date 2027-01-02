import assert from "node:assert/strict";
import { test } from "node:test";
import { staleNames } from "./named-things.ts";

const MAP_FOLDER = "apps/service/src/modules/files";
const present = new Set([
  "docs/spec/files.md",
  ".devcontainer",
  "apps/service/src/e2e.ts",
  "apps/service/src/modules/busy-work/index.ts",
  "apps/service/src/modules/files/domain/bin.ts",
  "apps/web/src/shell/time.ts",
  "tools/release/pack.ts",
]);
const repository = {
  has: (path: string) => present.has(path),
  identifiers: new Set(["LanternShelf", "polishLantern", "LANTERN_HOURS"]),
};
const problemsOf = (handwritten: string) => staleNames(handwritten, MAP_FOLDER, repository);

test("a link to a missing file is reported by its line", () => {
  const text = [
    "# Files",
    "[spec](../../../../../docs/spec/files.md#bin), [web](https://example.com/a.md), [here](#files)",
    "[old](../../../../../docs/spec/gone.md#bin)",
  ].join("\n");

  assert.deepEqual(problemsOf(text), [
    "line 3 links to ../../../../../docs/spec/gone.md#bin, which doesn't exist",
  ]);
});

test("a path is looked for from the map's folder, the workspaces and the repository root", () => {
  const found = [
    "`domain/bin.ts`",
    "`src/e2e.ts`",
    "`busy-work/index.ts`",
    "`../busy-work/index.js`",
    "`shell/time.ts`",
    "`tools/release/pack.ts`",
  ].join(", ");

  assert.deepEqual(problemsOf(`${found}\n\`domain/gone.ts\`, \`.devcontainer/gone.json\``), [
    "line 2 names the file `domain/gone.ts`, which doesn't exist",
    "line 2 names the file `.devcontainer/gone.json`, which doesn't exist",
  ]);
});

test("a name of joined words in no source file is reported", () => {
  const text =
    "`LanternShelf`, `polishLantern`, `LANTERN_HOURS`\n`GoneShelf`, `refuseGone`, `GONE_PERIOD`";

  assert.deepEqual(problemsOf(text), [
    "line 2 names `GoneShelf`, which no source file has",
    "line 2 names `refuseGone`, which no source file has",
    "line 2 names `GONE_PERIOD`, which no source file has",
  ]);
});

test("everything else in backticks is left alone", () => {
  const others = [
    "`bin`",
    "`Bin`",
    "`npm run maps`",
    "`GET /files/:id`",
    "`recorded/*.json`",
    "`domain/{a,b}.ts`",
    "`<home>/settings.json`",
    "`.gemini/settings.json`",
    "`e2e-results/service.log`",
    "`goneCall()`",
    "`[gone](gone.md)`",
  ];

  assert.deepEqual(problemsOf(others.join(" ")), []);
});
