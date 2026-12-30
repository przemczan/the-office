/**
 * Asks the questions on a real engine and records its answers in samples/. Real model calls: run by
 * hand only, never by a test.
 *
 *   npm run ask --workspace @the-office/openui-proof -- --engine claude-code --format own \
 *     [--model claude-haiku-5-5] [--questions week,waiting]
 */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { askClaudeCode } from "./ask-claude-code.ts";
import { askCopilotCli } from "./ask-copilot-cli.ts";
import { OWN_BLOCK_INSTRUCTIONS } from "./own-block.ts";
import { messageOf, QUESTIONS } from "./questions.ts";
import { recordSamples, type Samples } from "./samples.ts";
import type { Asked, SessionAnswer } from "./session.ts";

const CHEAPEST_CLAUDE_MODEL = "claude-haiku-5-5";

const { values } = parseArgs({
  options: {
    engine: { type: "string" },
    format: { type: "string" },
    model: { type: "string", default: CHEAPEST_CLAUDE_MODEL },
    questions: { type: "string" },
  },
});

const ENGINES: Record<Samples["engine"], (asked: Asked, folder: string) => Promise<SessionAnswer>> =
  {
    "claude-code": (asked, folder) => askClaudeCode(asked, folder, values.model),
    "copilot-cli": askCopilotCli,
  };

const INSTRUCTIONS: Record<Samples["format"], () => Promise<string>> = {
  own: async () => OWN_BLOCK_INSTRUCTIONS,
  openui: () => readFile(path.join(import.meta.dirname, "openui-instructions.md"), "utf8"),
  none: async () => "",
};

function chosen<T extends string>(
  name: string,
  value: string | undefined,
  all: Record<T, unknown>,
): T {
  if (value === undefined || !Object.hasOwn(all, value)) {
    throw new Error(`--${name} is one of ${Object.keys(all).join(", ")}`);
  }
  return value as T;
}

const engine = chosen("engine", values.engine, ENGINES);
const format = chosen("format", values.format, INSTRUCTIONS);
const only = values.questions?.split(",");
const questions = QUESTIONS.filter(({ id }) => only?.includes(id) ?? true);
const instructions = await INSTRUCTIONS[format]();
const folder = await mkdtemp(path.join(tmpdir(), "openui-proof-"));

const answers: Samples["answers"] = [];
try {
  for (const question of questions) {
    const answer = await ENGINES[engine]({ message: messageOf(question), instructions }, folder);
    answers.push({ question: question.id, ...answer });
    console.log(`${question.id}: ${answer.outputTokens} tokens by ${answer.model}`);
  }
} finally {
  // What was answered was paid for, so it is kept even when a later question fails.
  if (answers.length > 0) {
    const recordedOn = new Date().toISOString().slice(0, 10);
    // Copilot CLI takes no model on this account, so it always runs on Auto.
    const model = engine === "copilot-cli" ? "auto" : values.model;
    console.log(await recordSamples({ engine, model, format, recordedOn, answers }));
  }
  await rm(folder, { recursive: true, force: true });
}
