import path from "node:path";
import { fileURLToPath } from "node:url";
import type { HtmlTagDescriptor, Plugin } from "vite";
import { appearanceScript } from "./appearance/apply-appearance.ts";

const LOGO_FOLDER = fileURLToPath(new URL("../../../design-system/assets/logo/", import.meta.url));

/** The tab bar follows the system's colour setting, never the palette the page shows. */
const FAVICONS = [
  { file: "the-office-icon-light.svg", media: "(prefers-color-scheme: light)" },
  { file: "the-office-icon-dark.svg", media: "(prefers-color-scheme: dark)" },
] as const;

/**
 * The Vite settings an app needs to build with @the-office/ui, whose components are the design
 * system's .jsx files outside the app's root, and the page's favicons and appearance.
 */
export function designSystem(): Plugin {
  return {
    name: "the-office:design-system",
    config: () => ({
      // The .jsx files resolve react from design-system/; one copy keeps hooks working.
      resolve: { dedupe: ["react", "react-dom"] },
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              // Icon keeps every Lucide icon (index.ts): a chunk of their own, changed only with
              // the pinned version, so a new build of the app leaves it cached.
              groups: [{ name: "lucide-icons", test: /[\\/]node_modules[\\/]lucide[\\/]/ }],
            },
          },
        },
      },
    }),
    transformIndexHtml: {
      // Before Vite's own pass, which turns each favicon's path into an asset of the build.
      order: "pre",
      handler: (_html, { filename }) => [...faviconTags(filename), appearanceTag()],
    },
  };
}

function faviconTags(htmlFile: string): HtmlTagDescriptor[] {
  const folder = path.relative(path.dirname(htmlFile), LOGO_FOLDER).split(path.sep).join("/");
  return FAVICONS.map(({ file, media }) => ({
    tag: "link",
    attrs: { rel: "icon", type: "image/svg+xml", media, href: `${folder}/${file}` },
    injectTo: "head",
  }));
}

// The appearance is set before the first paint, so a dark palette never shows the page white.
function appearanceTag(): HtmlTagDescriptor {
  return { tag: "script", children: appearanceScript(), injectTo: "head-prepend" };
}
