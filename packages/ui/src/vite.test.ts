// @vitest-environment node
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { HtmlTagDescriptor } from "vite";
import { expect, it } from "vitest";
import { designSystem } from "./vite.ts";

const PAGE = fileURLToPath(new URL("../../../apps/web/index.html", import.meta.url));

function tagsOf(htmlFile: string): readonly HtmlTagDescriptor[] {
  const { transformIndexHtml } = designSystem();
  if (typeof transformIndexHtml !== "object") throw new Error("The plugin changes no page.");
  const handler = transformIndexHtml.handler as (
    html: string,
    page: { readonly filename: string },
  ) => HtmlTagDescriptor[];
  return handler("", { filename: htmlFile });
}

it("links the light and the dark icon as favicons, by the system's colour setting", () => {
  const icons = tagsOf(PAGE).filter(({ attrs }) => attrs?.["rel"] === "icon");

  expect(
    icons.map(({ attrs }) => [attrs?.["media"], path.basename(String(attrs?.["href"]))]),
  ).toEqual([
    ["(prefers-color-scheme: light)", "the-office-icon-light.svg"],
    ["(prefers-color-scheme: dark)", "the-office-icon-dark.svg"],
  ]);
  for (const { attrs } of icons) {
    expect(existsSync(path.resolve(path.dirname(PAGE), String(attrs?.["href"])))).toBe(true);
  }
});
