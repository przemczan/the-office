import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { WIDE_PAGE_WIDTH_PX } from "./shell/use-page-width.ts";

const WIDEST_STANDARD_PAGE_PX = 1224;

function stylesheetsIn(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const file = path.join(folder, name);
    if (statSync(file).isDirectory()) return stylesheetsIn(file);
    return file.endsWith(".css") ? [file] : [];
  });
}

/** The smallest page a width condition holds on: `max-width: 1224px` ends the standard layout. */
function smallestPage(kind: string, px: number): number {
  return kind === "min" ? px : px + 1;
}

it("the Wide page tier is the one page width above the standard layout a stylesheet names", () => {
  const strays = stylesheetsIn(import.meta.dirname).flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(/@container page\b[^{]*/g)].flatMap(([prelude]) =>
      [...prelude.matchAll(/(min|max)-width:\s*(\d+)px/g)]
        .filter(([, kind = "", width]) => {
          const tier = smallestPage(kind, Number(width));
          return tier > WIDEST_STANDARD_PAGE_PX + 1 && tier !== WIDE_PAGE_WIDTH_PX;
        })
        .map(([condition]) => `${path.relative(process.cwd(), file)}: ${condition}`),
    ),
  );
  expect(
    strays,
    `only ${WIDE_PAGE_WIDTH_PX}px of page may be named above ${WIDEST_STANDARD_PAGE_PX}px`,
  ).toEqual([]);
});
