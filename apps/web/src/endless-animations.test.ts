import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const SOURCE_FOLDERS = [
  import.meta.dirname,
  path.resolve(import.meta.dirname, "../../../packages/ui/src"),
];
const OPT_IN = "animation-play-state: var(--endless-play-state)";

function stylesheetsIn(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const file = path.join(folder, name);
    if (statSync(file).isDirectory()) return stylesheetsIn(file);
    return file.endsWith(".css") ? [file] : [];
  });
}

/** Declaration blocks `selector { ... }` with no nested braces; keyframes and media wrappers are skipped over. */
function endlessRulesWithoutPause(css: string): string[] {
  const reducedMotion = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{/g)].map(
    (match) => match.index,
  );
  const insideReducedMotion = (index: number): boolean =>
    reducedMotion.some((start) => index > start && !css.slice(start, index).includes("\n}\n"));
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, , body]) => /animation(-iteration-count)?:[^;]*\binfinite\b/.test(body ?? ""))
    .filter((match) => !(match[2] ?? "").includes(OPT_IN) && !insideReducedMotion(match.index))
    .map(([, selector]) => (selector ?? "").trim());
}

it("every endless animation in a stylesheet pauses with the page's switch", () => {
  const missing = SOURCE_FOLDERS.flatMap(stylesheetsIn).flatMap((file) =>
    endlessRulesWithoutPause(readFileSync(file, "utf8")).map(
      (selector) => `${path.relative(process.cwd(), file)}: ${selector}`,
    ),
  );
  expect(missing, `add \`${OPT_IN};\` after the animation`).toEqual([]);
});
