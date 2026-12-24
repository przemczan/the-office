import type { RunAnswer } from "./guard-answers.js";
import type { InstalledApp } from "./installed-app.js";
import {
  hideSecretLookalikes,
  hideTexts,
  newestPart,
  printable,
  withoutStartOfText,
} from "./output-masking.js";
import { questionHintFor, type RunEnding } from "./record.js";

/** How a run ended, its output still as the Server printed it. */
export interface RunResult {
  readonly ending: RunEnding;
  readonly reason: string | null;
  readonly exitCode: number | null;
  readonly output: string | null;
  /** What the connection already left out of the output's start. */
  readonly cutBytes: number;
}

/** An output as it is kept: masked, and its newest part. */
export interface KeptOutput {
  readonly output: string | null;
  readonly cutBytes: number;
}

export function didNotStart(reason: string): RunResult {
  return { ending: "did-not-start", reason, exitCode: null, output: null, cutBytes: 0 };
}

/** A run whose command ended by itself: by its exit code. */
export function endedWith(
  { exitCode, output }: Extract<RunAnswer, { kind: "ended" }>,
  cutBytes: number,
): RunResult {
  if (exitCode === 0) return { ending: "succeeded", reason: null, exitCode, output, cutBytes };
  const reason = questionHintFor(output) ?? null;
  return { ending: "failed", reason, exitCode, output, cutBytes };
}

/** Masks an output whole before it is cut, so no secret is left in half. */
export function keptOutput(
  { textsToHide }: InstalledApp,
  { output, cutBytes }: Pick<RunResult, "output" | "cutBytes">,
  hideProjectSecrets: (output: string) => string,
): KeptOutput {
  if (output === null) return { output, cutBytes };
  return newestOf(hideTexts(hideProjectSecrets(printable(output)), textsToHide), cutBytes);
}

/**
 * The same for an output still coming: its whole lines, but for an end that may be the start of a
 * secret of several lines. Null while there is none, so what was kept before a lost connection stays.
 */
export function keptOutputSoFar(
  { textsToHide }: InstalledApp,
  { output, cutBytes }: { readonly output: string; readonly cutBytes: number },
  hideProjectSecretsSoFar: (output: string) => string,
): KeptOutput {
  const printed = hideProjectSecretsSoFar(printable(output));
  const lines = printed.slice(0, printed.lastIndexOf("\n") + 1);
  const masked = withoutStartOfText(hideTexts(lines, textsToHide), textsToHide);
  return masked === "" ? { output: null, cutBytes: 0 } : newestOf(masked, cutBytes);
}

function newestOf(masked: string, cutBytes: number): KeptOutput {
  const kept = newestPart(hideSecretLookalikes(masked));
  return { output: kept.output, cutBytes: cutBytes + kept.cutBytes };
}
