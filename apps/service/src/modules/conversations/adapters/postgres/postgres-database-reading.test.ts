import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatabaseUrl } from "../../../../../test/test-database.js";
import { DedicatedConnections } from "../../../../platform/database/dedicated-connections.js";
import { EXCLUDED_TABLES } from "../../domain/database-reading-rules.js";
import { ROWS_READ } from "../../ports/database-reading.js";
import { PostgresDatabaseReading } from "./postgres-database-reading.js";

const reading = (): PostgresDatabaseReading =>
  new PostgresDatabaseReading(new DedicatedConnections(testDatabaseUrl()));

describe("PostgresDatabaseReading", () => {
  it("answers a query's rows, its columns by name", async () => {
    const outcome = await reading().query("SELECT 1 AS one, 'a' AS letter;");

    expect(outcome).toEqual({
      kind: "rows",
      columns: ["one", "letter"],
      rows: [[1, "a"]],
      more: false,
    });
  });

  it("answers at most ROWS_READ rows and says the query has more", async () => {
    const outcome = await reading().query("SELECT n FROM generate_series(1, 500) AS n");

    expect(outcome).toMatchObject({ kind: "rows", more: true });
    expect(outcome.kind === "rows" && outcome.rows.length).toBe(ROWS_READ);
  });

  it("refuses a table holding secrets, also behind a subquery", async () => {
    const outcome = await reading().query(
      "SELECT count(*) FROM (SELECT * FROM tasks WHERE EXISTS (SELECT 1 FROM users)) AS t",
    );

    expect(outcome).toEqual({
      kind: "refused",
      reasons: ["It reads users, which holds secrets or credentials and is never read."],
    });
  });

  it("refuses a table outside The Office's own", async () => {
    expect(await reading().query("SELECT rolname FROM pg_authid")).toMatchObject({
      kind: "refused",
    });
  });

  it("refuses a session's advisory lock, which would outlive the read", async () => {
    expect(await reading().query("SELECT pg_advisory_lock(42)")).toEqual({
      kind: "refused",
      reasons: ["It calls pg_advisory_lock, which isn't called."],
    });
  });

  it.each([
    [
      "planning folds before the plan is checked",
      "SELECT id FROM tasks WHERE title = (table_to_xml('users', true, true, '')::text::int)::text",
    ],
    [
      "a LIMIT holds, which the plan doesn't show",
      "SELECT 1 AS one LIMIT (pg_advisory_lock(7)::text || '1')::int",
    ],
  ])("refuses a refused function %s, before Postgres plans it", async (_, sql) => {
    expect(await reading().query(sql)).toMatchObject({ kind: "refused" });
  });

  it("refuses a table read in a LIMIT's subquery", async () => {
    expect(await reading().query("SELECT 1 AS one LIMIT (SELECT count(*) FROM users)")).toEqual({
      kind: "refused",
      reasons: ["It reads users, which holds secrets or credentials and is never read."],
    });
  });

  it("refuses a function the database leaves to no one but its superusers", async () => {
    expect(await reading().query("SELECT pg_ls_dir('.')")).toMatchObject({ kind: "refused" });
  });

  it("refuses a query that locks rows", async () => {
    expect(await reading().query("SELECT id FROM tasks FOR UPDATE")).toEqual({
      kind: "refused",
      reasons: ["It writes or locks rows; only reading queries run."],
    });
  });

  it.each([
    "DELETE FROM tasks",
    "WITH gone AS (DELETE FROM tasks RETURNING id) SELECT * FROM gone",
    "SELECT 1; SELECT 2",
    "SET statement_timeout = 0",
  ])("runs no write, no second statement and nothing but a query: %s", async (sql) => {
    expect(await reading().query(sql)).toMatchObject({ kind: "failed" });
  });

  it("lists the tables it may read with their columns, never an excluded one", async () => {
    const tables = await reading().tables();

    expect(tables.find(({ name }) => name === "tasks")?.columns).toContainEqual({
      name: "title",
      type: "text",
    });
    expect(tables.filter(({ name }) => EXCLUDED_TABLES.has(name))).toEqual([]);
  });
});

/**
 * Columns whose names look like a secret's but hold none, by table: token counts and times. Add a
 * column here only when it holds no secret; one that does takes its table into `EXCLUDED_TABLES`.
 */
const HARMLESS_LOOKALIKES: Readonly<Record<string, readonly string[]>> = {
  engine_caps: ["daily_tokens"],
  experiments: ["tokens", "tokens_spent"],
  shelf_tools: ["token_limit"],
  stage_runs: ["tokens"],
  sub_agents_and_processes: ["total_tokens"],
  tasks: ["estimated_tokens"],
  threads: ["running_turn_tokens", "tokens"],
  usage_window_samples: ["tokens"],
};

/**
 * The columns that hold secrets though their names don't say so, by table: Secret variables'
 * values in a Project's environment and its test targets, Server values, an engine's key; and what
 * no Agent sees of a Server or of an Experiment's final check.
 */
const SECRETS_BY_TABLE: Readonly<Record<string, readonly string[]>> = {
  projects: ["environment"],
  environment_checks: ["environment"],
  test_targets: ["settings"],
  mcp_servers: ["server_values"],
  project_server_values: ["value"],
  engines: ["key"],
  experiment_final_checks: ["command_line", "label", "data_folder"],
  servers: ["address", "port", "confirmed_host_key", "host_key_to_confirm"],
};

const LOOKS_SECRET =
  /^(secret|client_secret)$|token|private_key|api_key|credential|recovery|password/;

describe("the tables query_database never reads", () => {
  let client: Client;

  beforeAll(async () => {
    client = new Client({ connectionString: testDatabaseUrl() });
    await client.connect();
  });

  afterAll(async () => {
    await client.end();
  });

  it("hold every column that looks like a secret, but for the known harmless ones", async () => {
    const { rows } = await client.query<{ table: string; column: string }>(
      `SELECT table_name AS table, column_name AS column FROM information_schema.columns
        WHERE table_schema = 'public' ORDER BY table_name, column_name`,
    );

    const readable = rows.filter(
      ({ table, column }) =>
        LOOKS_SECRET.test(column) &&
        !EXCLUDED_TABLES.has(table) &&
        !(HARMLESS_LOOKALIKES[table] ?? []).includes(column),
    );

    expect(readable).toEqual([]);
  });

  it("hold every column known to keep secrets under another name", async () => {
    const { rows } = await client.query<{ table: string; column: string }>(
      `SELECT table_name AS table, column_name AS column FROM information_schema.columns
        WHERE table_schema = 'public'`,
    );
    const present = new Set(rows.map(({ table, column }) => `${table}.${column}`));
    const known = Object.entries(SECRETS_BY_TABLE).flatMap(([table, columns]) =>
      columns.map((column) => `${table}.${column}`),
    );

    expect(
      known.filter((column) => !present.has(column)),
      "renamed or gone",
    ).toEqual([]);
    expect(Object.keys(SECRETS_BY_TABLE).filter((table) => !EXCLUDED_TABLES.has(table))).toEqual(
      [],
    );
  });

  it("each still exist, so a renamed one isn't left readable under its new name", async () => {
    const { rows } = await client.query<{ table: string }>(
      `SELECT table_name AS table FROM information_schema.tables WHERE table_schema = 'public'`,
    );
    const tables = new Set(rows.map(({ table }) => table));

    expect([...EXCLUDED_TABLES].filter((table) => !tables.has(table))).toEqual([]);
  });
});
