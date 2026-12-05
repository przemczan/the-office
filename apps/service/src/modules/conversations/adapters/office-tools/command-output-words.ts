import type { OfficeToolResult } from "../../../engine/index.js";

/** How many of a command's last output lines an Office tool's answer gives. */
const OUTPUT_TAIL_LINES = 40;

/** An Office tool's answer that says why the call didn't run, or didn't pass. */
export function refusal(text: string): OfficeToolResult {
  return { text, isError: true };
}

/** The last lines of the output, as Projects stored it, masked. */
export function tailOf(output: string): string {
  return output.trimEnd().split(/\r?\n/).slice(-OUTPUT_TAIL_LINES).join("\n");
}

/** The text in a code block whose fence no line of it closes. */
export function fenced(text: string): string {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map(([run]) => run.length));
  const fence = "`".repeat(longest + 1);
  return `${fence}\n${text}\n${fence}`;
}
