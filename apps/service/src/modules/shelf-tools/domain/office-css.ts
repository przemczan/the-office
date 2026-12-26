import { OFFICE_FONTS_FOLDER } from "./tool-files.js";

export const SANS_FONT = "Geist-Variable.woff2";
export const MONO_FONT = "GeistMono-Variable.woff2";
/** The fonts in the folder `office-fonts/` beside every tool's files. */
export const OFFICE_FONTS: readonly string[] = [SANS_FONT, MONO_FONT];

/** The colours a tool opens in, by their token's name, each one the contract let through. */
export interface ToolLook {
  readonly base: "light" | "dark";
  readonly colours: Readonly<Record<string, string>>;
}

/**
 * The Office's look for a tool (spec §2.19, "Files"): its fonts, its colours as custom properties
 * and its plain controls. Each rule is in `:where()`, so any rule of the tool's own wins.
 */
export function officeCss({ base, colours }: ToolLook): string {
  const properties = Object.entries(colours).map(([name, colour]) => `  --${name}: ${colour};`);
  return `${fontFace("Geist", SANS_FONT)}
${fontFace("Geist Mono", MONO_FONT)}
:root {
  color-scheme: ${base};
${properties.join("\n")}
  --font-sans: "Geist", system-ui, sans-serif;
  --font-mono: "Geist Mono", ui-monospace, monospace;
}
${CONTROLS}`;
}

function fontFace(family: string, file: string): string {
  return `@font-face { font-family: "${family}"; src: url("${OFFICE_FONTS_FOLDER}/${file}") format("woff2"); font-weight: 100 900; font-display: swap; }`;
}

const CONTROLS = `:where(*, ::before, ::after) { box-sizing: border-box; }
:where(body) { margin: 0; padding: 16px; background: var(--bg); color: var(--fg-1); font: 400 14px/1.5 var(--font-sans); }
:where(h1, h2, h3) { margin: 0 0 8px; line-height: 1.3; font-weight: 600; }
:where(h1) { font-size: 20px; }
:where(h2) { font-size: 16px; }
:where(h3) { font-size: 14px; }
:where(a) { color: var(--accent-subtle-fg); }
:where(small) { color: var(--fg-2); font-size: 12px; }
:where(code, pre, kbd) { font-family: var(--font-mono); font-size: 13px; }
:where(hr) { border: 0; border-top: 1px solid var(--border); }
:where(button, input, select, textarea) { font: inherit; color: var(--fg-1); }
:where(button, select, textarea, input:not([type="checkbox"], [type="radio"], [type="range"], [type="color"])) { min-height: 34px; padding: 6px 12px; border: 1px solid var(--border-strong); border-radius: 6px; background: var(--surface); }
:where(button) { cursor: pointer; font-weight: 500; }
:where(button:hover) { background: var(--surface-hover); }
:where(button[type="submit"], button.primary) { border-color: transparent; background: var(--primary); color: var(--primary-fg); }
:where(button[type="submit"]:hover, button.primary:hover) { background: var(--primary-hover); }
:where(button.danger) { color: var(--danger-fg); }
:where(button, input, select, textarea):where(:disabled) { cursor: not-allowed; color: var(--fg-disabled); }
:where(:focus-visible) { outline: 2px solid var(--border-focus); outline-offset: 1px; }
:where(input[type="checkbox"], input[type="radio"], input[type="range"], progress) { accent-color: var(--accent); }
:where(label) { font-size: 13px; font-weight: 500; }
:where(table) { width: 100%; border-collapse: collapse; }
:where(th, td) { padding: 8px; border-bottom: 1px solid var(--border); text-align: left; }
:where(th) { color: var(--fg-2); font-size: 12px; font-weight: 500; }
@media (pointer: coarse) { :where(button, select, textarea, input) { min-height: 44px; font-size: 16px; } }
`;
