import assert from "node:assert/strict";
import { test } from "node:test";
import { importingParts } from "./used-by.ts";

const WORK = "apps/service/src/modules/work";
const FILES = "apps/service/src/modules/files";
const WEB = "apps/web/src";
const WORK_SURFACE = "apps/web/src/surfaces/work";
const CONTRACTS = "packages/contracts/src";
const mapped = [WORK, FILES, WEB, WORK_SURFACE, CONTRACTS];

test("each importing part is listed once, sorted, with the names all its files import", () => {
  const parts = importingParts(
    [
      { path: `${WORK}/b.ts`, text: 'import { Space } from "../files/index.js";' },
      { path: `${WORK}/domain/a.ts`, text: 'import type { Bin } from "../../files/index.js";' },
      { path: `${WORK}/c.ts`, text: 'import { Space } from "../files/index.js";' },
      {
        path: "apps/service/src/app.module.ts",
        text: 'import { FilesModule } from "./modules/files/index.js";',
      },
    ],
    mapped,
  );

  assert.deepEqual(parts.get(FILES), [
    { folder: "apps/service/src", names: ["FilesModule"] },
    { folder: WORK, names: ["Bin", "Space"] },
  ]);
  assert.deepEqual(parts.get(WORK), []);
});

test("a file belongs to the deepest mapped folder, as importer and as imported", () => {
  const parts = importingParts(
    [
      { path: `${WORK_SURFACE}/board.tsx`, text: 'import { Toast } from "../../shell/toast.tsx";' },
      { path: `${WEB}/app.tsx`, text: 'import { Board } from "./surfaces/work/board.tsx";' },
      { path: `${WEB}/main.tsx`, text: 'import { App } from "./app.tsx";' },
    ],
    mapped,
  );

  assert.deepEqual(parts.get(WEB), [{ folder: WORK_SURFACE, names: ["Toast"] }]);
  assert.deepEqual(parts.get(WORK_SURFACE), [{ folder: WEB, names: ["Board"] }]);
});

test("the contracts package and its entries lead to its folder, other packages nowhere", () => {
  const parts = importingParts(
    [
      { path: `${WORK}/a.ts`, text: 'import type { Task } from "@the-office/contracts";' },
      {
        path: `${FILES}/a.ts`,
        text: 'import { accessList } from "@the-office/contracts/shelf-tool-access-list";',
      },
      { path: `${WEB}/a.ts`, text: 'import { z } from "zod";' },
    ],
    mapped,
  );

  assert.deepEqual(parts.get(CONTRACTS), [
    { folder: FILES, names: ["accessList"] },
    { folder: WORK, names: ["Task"] },
  ]);
});

test("tests, what only tests use and files outside the apps and packages are no importers", () => {
  const text = 'import type { Task } from "@the-office/contracts";';
  const paths = [
    `${WORK}/a.test.ts`,
    `${WORK}/a.full.test.tsx`,
    `${WORK}/a.fixtures.ts`,
    `${WORK}/ports/a.contract.ts`,
    "apps/service/test/test-application.ts",
    "apps/web/e2e/work.e2e.ts",
    "tools/release/src/a.ts",
  ];

  const parts = importingParts(
    paths.map((path) => ({ path, text })),
    mapped,
  );
  assert.deepEqual(parts.get(CONTRACTS), []);
});
