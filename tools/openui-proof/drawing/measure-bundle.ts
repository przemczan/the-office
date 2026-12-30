/** What each format adds to a page that already has React, zod and The Office's components: run by hand. */
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { designSystem } from "@the-office/ui/vite";
import react from "@vitejs/plugin-react";
import { build } from "vite";

const FOLDER = path.join(import.meta.dirname, "dist");

/** What the web app has today, so only what a format brings counts. */
const TODAY = `
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { z } from "zod";
import { partSchema } from "../../src/parts.ts";
import { PartView } from "../src/views.tsx";
globalThis.kept = [StrictMode, createRoot, Markdown, remarkGfm, z, partSchema, PartView];
`;
const ENTRIES = {
  today: TODAY,
  "own block": `${TODAY}
import { readOwnBlock } from "../../src/own-block.ts";
globalThis.keptToo = readOwnBlock;`,
  OpenUI: `${TODAY}
import { Renderer } from "@openuidev/react-lang";
import { library } from "../src/library.tsx";
globalThis.keptToo = [Renderer, library];`,
};

async function sizeOf(name: string, code: string) {
  const entry = path.join(FOLDER, `${name.replace(" ", "-")}.entry.ts`);
  await writeFile(entry, code);
  const built = await build({
    configFile: false,
    logLevel: "warn",
    root: import.meta.dirname,
    plugins: [react(), designSystem()],
    build: { write: false, rolldownOptions: { input: entry } },
  });
  const outputs = [built].flat().flatMap((one) => ("output" in one ? one.output : []));
  const scripts = outputs.flatMap((output) => (output.type === "chunk" ? [output.code] : []));
  const all = scripts.join("\n");
  return {
    bytes: Buffer.byteLength(all),
    gzip: scripts.reduce((sum, script) => sum + gzipSync(script).length, 0),
    devtools: /jsdelivr|openui\.devtools\.autoMount/.test(all),
    telemetry: /posthog/i.test(all),
  };
}

await mkdir(FOLDER, { recursive: true });
try {
  const today = await sizeOf("today", ENTRIES.today);
  for (const [name, code] of Object.entries(ENTRIES)) {
    const { bytes, gzip, devtools, telemetry } = await sizeOf(name, code);
    const added = `+${((bytes - today.bytes) / 1024).toFixed(1)} kB, +${((gzip - today.gzip) / 1024).toFixed(1)} kB gzip`;
    console.log(`${name}: ${added}; devtools ${devtools}, telemetry ${telemetry}`);
  }
} finally {
  await rm(FOLDER, { recursive: true, force: true });
}
