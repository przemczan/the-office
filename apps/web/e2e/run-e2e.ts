import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { E2E_DOMAIN_NAMES, isDomain } from "./domains.ts";

// `npm run test:e2e [-- --domain <name>] [--full] [Playwright's arguments]`: the smoke tests of
// every domain, or of the one named; with --full, every test of them. Playwright's own arguments
// follow, such as --list or a file. `test:e2e:full` is the same with --full.
const USAGE = `Usage: npm run test:e2e -- [--domain <${E2E_DOMAIN_NAMES.join("|")}>] [--full] [Playwright arguments]`;

const { domain, full, rest } = parse(process.argv.slice(2));
const playwright = createRequire(import.meta.url).resolve("@playwright/test/cli");
const playwrightArguments = [
  playwright,
  "test",
  ...(rest.some(isRetries) ? [] : ["--retries=1"]),
  ...rest,
];
const result = spawnSync(process.execPath, playwrightArguments, {
  cwd: fileURLToPath(new URL("..", import.meta.url)),
  stdio: "inherit",
  env: {
    ...process.env,
    ...(domain !== undefined && { E2E_DOMAIN: domain }),
    ...(full && { E2E_LEVEL: "full" }),
  },
});
process.exit(result.status ?? 1);

function isRetries(argument: string): boolean {
  return argument === "--retries" || argument.startsWith("--retries=");
}

function parse(args: readonly string[]): { domain?: string; full: boolean; rest: string[] } {
  let named: string | undefined;
  let asked = false;
  const others: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index] ?? "";
    if (argument === "--full") asked = true;
    else if (argument === "--domain") named = args[++index];
    else if (argument.startsWith("--domain=")) named = argument.slice("--domain=".length);
    else others.push(argument);
  }
  if (named !== undefined && !isDomain(named)) {
    console.error(`${USAGE}\nNo domain is called ${named}.`);
    process.exit(2);
  }
  return { ...(named !== undefined && { domain: named }), full: asked, rest: others };
}
