import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

/** The Wide page tier (UI rules 4.1 "Wide pages"): the one page width above 1225 a stylesheet may name. */
const WIDE_PAGE_PX = 1800;
const WIDEST_STANDARD_PAGE_PX = 1224;

function stylesheetsIn(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const file = path.join(folder, name);
    if (statSync(file).isDirectory()) return stylesheetsIn(file);
    return file.endsWith(".css") ? [file] : [];
  });
}

it("the Wide page tier is the one page width above the standard layout a stylesheet names", () => {
  const strays = stylesheetsIn(import.meta.dirname).flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(/@container page \([^)]*\)/g)]
      .flatMap(([query]) => [...query.matchAll(/(min|max)-width:\s*(\d+)px/g)])
      .filter(([query, kind, width]) => {
        const px = Number(width);
        const lowerBound = kind === "min" ? px - 1 : px;
        return lowerBound > WIDEST_STANDARD_PAGE_PX && px !== WIDE_PAGE_PX && query !== undefined;
      })
      .map(([query]) => `${path.relative(process.cwd(), file)}: ${query}`),
  );
  expect(
    strays,
    `only ${WIDE_PAGE_PX}px of page may be named above ${WIDEST_STANDARD_PAGE_PX}px`,
  ).toEqual([]);
});
