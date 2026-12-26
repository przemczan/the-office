/**
 * Checks that a language server answers:
 *   node tools/language-servers/src/main.ts <command> [<argument>...]
 */
import { checkLanguageServer, type TimeLimits } from "./language-server-check.ts";

/** Allows for a Java server's first start from a cold disk. */
const TIME_LIMITS: TimeLimits = { answerMs: 120_000, endMs: 15_000 };

const [command, ...commandArguments] = process.argv.slice(2);
if (command === undefined) {
  console.error("Usage: node tools/language-servers/src/main.ts <command> [<argument>...]");
  process.exit(2);
}

const stop = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => stop.abort());

const commandLine = [command, ...commandArguments].join(" ");
const result = await checkLanguageServer(command, commandArguments, TIME_LIMITS, stop.signal);
if (result.answered) {
  console.log(`${commandLine} answers`);
} else {
  console.error(`The language server ${commandLine} ${result.reason}.`);
  console.error(result.output === "" ? "It wrote nothing." : `It wrote:\n${result.output}`);
  console.error("What to do: docs/language-servers.md.");
  process.exitCode = 1;
}
