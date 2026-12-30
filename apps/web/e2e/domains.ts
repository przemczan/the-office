import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * The product areas the end-to-end files belong to: each file in exactly one, so a run can be one
 * domain's. The domains are listed in e2e/MAP.md.
 */
export const E2E_DOMAINS = {
  people: ["people.e2e.ts", "chat-stop-and-delete.e2e.ts", "chat.phone.e2e.ts"],
  work: [
    "work.e2e.ts",
    "work-engine.e2e.ts",
    "task-kinds.e2e.ts",
    "publish-a-branch.e2e.ts",
    "slow-remote.e2e.ts",
    "days.e2e.ts",
    "roadmaps.e2e.ts",
    "experiments.e2e.ts",
    "page-requests.e2e.ts",
    "now.phone.e2e.ts",
    "board.phone.e2e.ts",
    "task.phone.e2e.ts",
    "initiative.phone.e2e.ts",
  ],
  projects: [
    "projects.e2e.ts",
    "project-engine.e2e.ts",
    "routines.e2e.ts",
    "test-instances.e2e.ts",
    "installed-apps.e2e.ts",
    "servers.e2e.ts",
    "servers.phone.e2e.ts",
  ],
  settings: ["settings.e2e.ts", "settings.phone.e2e.ts", "skills.e2e.ts", "mcp-servers.e2e.ts"],
  shell: [
    "shell.e2e.ts",
    "shell.phone.e2e.ts",
    "no-sideways-scroll.phone.e2e.ts",
    "live-view.e2e.ts",
    "stats.e2e.ts",
    "activity.e2e.ts",
  ],
  accounts: [
    "sign-in.e2e.ts",
    "signing-in.e2e.ts",
    "office-identity.e2e.ts",
    "users.e2e.ts",
    "passkeys.e2e.ts",
    "authenticator.e2e.ts",
    "account-notifications.e2e.ts",
  ],
  files: [
    "files-spaces.e2e.ts",
    "files-space-links.e2e.ts",
    "files-space-editing.e2e.ts",
    "files-spaces.phone.e2e.ts",
  ],
  tools: ["tool-shelf.e2e.ts", "tool-files.e2e.ts", "tool-shelf.phone.e2e.ts"],
  // The queue is one for the Office and any release weighs all of it: each of these runs alone.
  queue: ["queue.e2e.ts"],
  updates: ["updates.e2e.ts"],
} as const satisfies Record<string, readonly string[]>;

export type E2eDomain = keyof typeof E2E_DOMAINS;

export const E2E_DOMAIN_NAMES = Object.keys(E2E_DOMAINS) as E2eDomain[];

/** A run is the smoke tests (`@smoke`: a few per domain) or every test. */
export type E2eLevel = "smoke" | "full";

/** The file the `queue` project runs, and the one the `updates` project runs. */
export const QUEUE_FILE = "queue.e2e.ts";
export const UPDATES_FILE = "updates.e2e.ts";

/** The file whose `@hires` tests hire the Planner and a Developer, which other domains' tests need. */
export const HIRING_FILE = "people.e2e.ts";

/** The domains whose tests need nobody hired, so a run of one alone skips the `@hires` tests. */
export const DOMAINS_WITHOUT_HIRES: readonly E2eDomain[] = ["accounts", "files", "tools"];

export function isDomain(name: string): name is E2eDomain {
  return Object.hasOwn(E2E_DOMAINS, name);
}

export function domainFiles(domain: E2eDomain): readonly string[] {
  return E2E_DOMAINS[domain];
}

/** The `*.e2e.ts` files of this folder that no domain lists, so a new file can't go unrun. */
export function filesWithoutDomain(): string[] {
  const listed = new Set<string>(Object.values(E2E_DOMAINS).flat());
  const folder = fileURLToPath(new URL(".", import.meta.url));
  return readdirSync(folder).filter((name) => name.endsWith(".e2e.ts") && !listed.has(name));
}
