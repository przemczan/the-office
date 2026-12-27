/**
 * What `query_database` may read of The Office's database (spec §6 › Reading the database): one
 * query, in the public schema, of no excluded table, calling no refused function, writing and
 * locking nothing. Postgres's plan of the query is what is checked, so a view, a CTE or a subquery
 * is checked by the tables and functions it really reaches.
 */

/**
 * The tables never read, whole: those holding a secret or a credential (a password's hash, a
 * sign-in's token, an OAuth client's secret, a key, a Secret variable's or a Server value's value),
 * the Projects' and their checks' records whose environment keeps Secret variables' values, and the
 * Servers and their Installed apps, whose address, account, host key, Texts to hide and outputs
 * no Agent sees but through their own Office tools (spec §2.18, "Office tools"), and what the Shelf
 * tools saved, with its copies, which no Agent sees (spec §2.19, "Authority and tools"), and the
 * Experiments' final checks (spec §2.21, "How it stays hidden").
 * `postgres-database-reading.test.ts` fails on a new column that looks like one of these outside them.
 */
export const EXCLUDED_TABLES: ReadonlySet<string> = new Set([
  "users",
  "signed_in_devices",
  "pending_sign_ins",
  "recovery_codes",
  "authenticators",
  "passkeys",
  "first_run_setup",
  "google_client",
  "openid_connect_provider",
  "github_app",
  "github_sign_in",
  "files_space_credentials",
  "files_space_uploads",
  "project_adb_keys",
  "engines",
  "mcp_servers",
  "project_server_values",
  "projects",
  "environment_checks",
  "test_targets",
  "servers",
  "installed_apps",
  "installed_app_record_entries",
  "installed_app_command_chats",
  "experiment_final_checks",
  "shelf_tool_values",
  "shelf_tool_secrets",
  "shelf_tool_data_copies",
  "shelf_tool_copy_values",
]);

/** The schema whose tables are read: The Office's own; never pg_catalog or another's. */
export const READABLE_SCHEMA = "public";

/** The schema whose functions may be called, those of them the database leaves to anyone. */
export const CALLABLE_FUNCTIONS_SCHEMA = "pg_catalog";

/**
 * Functions refused by name although anyone may call them: those whose effect outlives the read
 * (a session's advisory lock, a setting, a notification, a signal to another session) or that run
 * SQL of their own, read files or large objects, or only wait.
 */
const REFUSED_FUNCTION_NAMES: ReadonlySet<string> = new Set([
  "pg_terminate_backend",
  "pg_cancel_backend",
  "pg_reload_conf",
  "pg_switch_wal",
  "pg_promote",
  "pg_start_backup",
  "pg_stop_backup",
  "set_config",
  "pg_notify",
  "pg_read_file",
  "pg_read_binary_file",
  "pg_stat_file",
  "dblink",
]);

/** Prefixes of the refused functions' names, each a family of the kinds above. */
const REFUSED_FUNCTION_PREFIXES: readonly string[] = [
  "pg_sleep",
  "pg_advisory",
  "pg_try_advisory",
  "pg_rotate_logfile",
  "pg_ls_",
  "pg_file_",
  "pg_logical_",
  "pg_replication_",
  "pg_create_",
  "pg_drop_",
  "pg_stat_reset",
  "pg_backup_",
  "dblink",
  "lo_",
];

/** The *_to_xml family, such as query_to_xml, runs the SQL it is given. */
const REFUSED_FUNCTION_INFIX = "_to_xml";

/**
 * Whether a function is refused by its name alone: the named ones and their families. The database
 * adds the functions it doesn't leave to anyone, and every function outside pg_catalog.
 */
export function refusedByName(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    REFUSED_FUNCTION_NAMES.has(lower) ||
    REFUSED_FUNCTION_PREFIXES.some((prefix) => lower.startsWith(prefix)) ||
    lower.includes(REFUSED_FUNCTION_INFIX)
  );
}

/** Plan nodes that write or lock rows: a data-modifying CTE, FOR UPDATE and the like. */
const WRITING_NODE_TYPES: ReadonlySet<string> = new Set(["ModifyTable", "LockRows"]);

// A plain identifier, matched whole, so a longer name isn't read as a refused one it ends with.
const PLAIN_NAME = /[A-Za-z_][A-Za-z0-9_$]*/g;

// A quoted identifier starting at every `"`, overlapping: a `"` inside a string constant can't
// then swallow the call after it as the inside of a quoted name.
const QUOTED_NAME = /(?="((?:[^"]|"")+)")/g;

// A name written with Unicode escapes, which no scan of the text reads as the function it names.
const UNICODE_ESCAPED_NAME = /u&"/i;

/**
 * Why the query's own text isn't run, checked before Postgres plans it: planning already runs
 * the stable functions it folds (`table_to_xml` among them), and the plan doesn't show a LIMIT's
 * or an OFFSET's expression, so a refused function there would run unseen.
 */
export function queryTextProblems(
  sql: string,
  isRefusedFunction: (name: string) => boolean,
): string[] {
  const problems = new Set<string>();
  if (UNICODE_ESCAPED_NAME.test(sql)) {
    problems.add('It writes a name with Unicode escapes (U&"…"); write names plainly.');
  }
  for (const name of calledNamesIn(sql)) {
    if (isRefusedFunction(name)) problems.add(`It calls ${name}, which isn't called.`);
  }
  return [...problems];
}

/**
 * Why the query whose plan this is (`EXPLAIN (VERBOSE, FORMAT JSON)`) isn't read, each reason once;
 * none when it may be. `isRefusedFunction` says whether a function name is refused, by its name or
 * by the database's own list.
 */
export function planProblems(
  plan: unknown,
  isRefusedFunction: (name: string) => boolean,
): string[] {
  const problems = new Set<string>();
  for (const node of planNodes(plan)) {
    const nodeType = node["Node Type"];
    if (typeof nodeType === "string" && WRITING_NODE_TYPES.has(nodeType)) {
      problems.add("It writes or locks rows; only reading queries run.");
    }
    const relation = node["Relation Name"];
    if (typeof relation === "string") {
      const schema = node["Schema"];
      if (schema !== READABLE_SCHEMA) {
        problems.add(
          `It reads ${String(schema)}.${relation}; only The Office's own tables are read.`,
        );
      } else if (EXCLUDED_TABLES.has(relation)) {
        problems.add(`It reads ${relation}, which holds secrets or credentials and is never read.`);
      }
    }
    const functionName = node["Function Name"];
    if (typeof functionName === "string" && node["Schema"] !== CALLABLE_FUNCTIONS_SCHEMA) {
      problems.add(`It calls ${String(node["Schema"])}.${functionName}, which isn't called.`);
    }
  }
  for (const name of planTexts(plan).flatMap((text) => [...calledNamesIn(text)])) {
    if (isRefusedFunction(name)) problems.add(`It calls ${name}, which isn't called.`);
  }
  return [...problems];
}

/** Every object of the plan, at any depth: its nodes, with their sub-plans and InitPlans. */
function planNodes(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.flatMap(planNodes);
  if (typeof value !== "object" || value === null) return [];
  const node = value as Record<string, unknown>;
  return [node, ...Object.values(node).flatMap(planNodes)];
}

/**
 * Every name the text calls: a plain or a quoted name followed by "(", past whitespace and
 * comments. A name in a string constant counts too, so such a query is refused rather than a call
 * missed.
 */
function calledNamesIn(text: string): Set<string> {
  const names = new Set<string>();
  for (const match of text.matchAll(PLAIN_NAME)) {
    if (isCallAt(text, match.index + match[0].length)) names.add(match[0].toLowerCase());
  }
  for (const match of text.matchAll(QUOTED_NAME)) {
    const quoted = match[1] ?? "";
    if (isCallAt(text, match.index + quoted.length + 2)) names.add(quoted.replaceAll('""', '"'));
  }
  return names;
}

/** Whether the text opens a call's "(" at `index`, past whitespace and comments. */
function isCallAt(text: string, index: number): boolean {
  let at = index;
  for (;;) {
    if (/\s/.test(text.charAt(at))) at += 1;
    else if (text.startsWith("--", at)) at = pastLineComment(text, at);
    else if (text.startsWith("/*", at)) at = pastBlockComment(text, at);
    else return text.charAt(at) === "(";
  }
}

function pastLineComment(text: string, start: number): number {
  const end = text.slice(start).search(/[\n\r]/);
  return end === -1 ? text.length : start + end;
}

// Past a block comment, which nests in Postgres: one opened inside it closes before it does.
function pastBlockComment(text: string, start: number): number {
  let depth = 0;
  let at = start;
  while (at < text.length) {
    if (text.startsWith("/*", at)) {
      depth += 1;
      at += 2;
    } else if (text.startsWith("*/", at)) {
      depth -= 1;
      at += 2;
      if (depth === 0) return at;
    } else {
      at += 1;
    }
  }
  return text.length;
}

function planTexts(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(planTexts);
  if (typeof value !== "object" || value === null) return [];
  return Object.values(value).flatMap(planTexts);
}
