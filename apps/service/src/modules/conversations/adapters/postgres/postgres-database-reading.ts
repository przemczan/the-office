import { Injectable } from "@nestjs/common";
import type { Client, QueryArrayConfig, QueryConfig } from "pg";
import { DedicatedConnections } from "../../../../platform/database/dedicated-connections.js";
import {
  CALLABLE_FUNCTIONS_SCHEMA,
  EXCLUDED_TABLES,
  planProblems,
  queryTextProblems,
  READABLE_SCHEMA,
  refusedByName,
} from "../../domain/database-reading-rules.js";
import {
  DatabaseReading,
  ROWS_READ,
  type DatabaseQueryOutcome,
  type ReadableTable,
} from "../../ports/database-reading.js";

const STATEMENT_TIMEOUT = "10s";

/**
 * pg sends a query over the extended protocol, which refuses a second statement, with
 * `queryMode`, which its types don't declare; with no values it would send the simple one.
 */
interface ExtendedQuery {
  readonly values: [];
  readonly queryMode: "extended";
}

function extended(text: string): QueryConfig<[]> & ExtendedQuery {
  return { text, values: [], queryMode: "extended" };
}

/**
 * Every function the database doesn't leave to anyone, and every function outside pg_catalog (The
 * Office's own and its extensions'), by name: on a superuser's connection, as a Compose install's,
 * the superuser-only file and admin functions would run, so their lack of a grant to PUBLIC is what
 * refuses them.
 */
const REFUSED_BY_THE_DATABASE = `SELECT DISTINCT p.proname AS name
  FROM pg_catalog.pg_proc p
  JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname <> '${CALLABLE_FUNCTIONS_SCHEMA}'
     OR NOT has_function_privilege('public', p.oid, 'EXECUTE')`;

const READABLE_COLUMNS = `SELECT c.table_name AS table, c.column_name AS name, c.data_type AS type
  FROM information_schema.columns c
  WHERE c.table_schema = '${READABLE_SCHEMA}'
  ORDER BY c.table_name, c.ordinal_position`;

/**
 * Reads The Office's database with SQL it didn't write. Each call opens a connection of its own
 * and ends it, never one of the pool's: a session-level effect a read-only transaction lets through
 * (an advisory lock above all, which would hold Start's locks on a pooled connection) ends with it.
 * The query runs in a read-only transaction that is always rolled back, with a statement timeout,
 * sent over the extended protocol so Postgres refuses a second statement, and wrapped as a
 * subquery, so only a query expression parses and its rows are capped; it runs only once its text
 * passes `queryTextProblems`, before it is planned, and its plan passes `planProblems`.
 */
@Injectable()
export class PostgresDatabaseReading extends DatabaseReading {
  constructor(private readonly connections: DedicatedConnections) {
    super();
  }

  async tables(): Promise<readonly ReadableTable[]> {
    return this.reading(async (client) => {
      const { rows } = await client.query<{ table: string; name: string; type: string }>(
        READABLE_COLUMNS,
      );
      const tables = new Map<string, { name: string; type: string }[]>();
      for (const { table, name, type } of rows) {
        if (EXCLUDED_TABLES.has(table)) continue;
        let columns = tables.get(table);
        if (!columns) tables.set(table, (columns = []));
        columns.push({ name, type });
      }
      return [...tables].map(([name, columns]) => ({ name, columns }));
    });
  }

  async query(sql: string): Promise<DatabaseQueryOutcome> {
    const statement = capped(sql);
    try {
      return await this.reading(async (client) => {
        const refused = await refusedByTheDatabase(client);
        const isRefused = (name: string): boolean => refused.has(name) || refusedByName(name);
        // Checked before EXPLAIN, since planning already runs the functions it folds.
        const textReasons = queryTextProblems(sql, isRefused);
        if (textReasons.length > 0) return { kind: "refused", reasons: textReasons };
        const reasons = planProblems(await planOf(client, statement), isRefused);
        if (reasons.length > 0) return { kind: "refused", reasons };
        const rowsQuery: QueryArrayConfig<[]> = { ...extended(statement), rowMode: "array" };
        const result = await client.query<unknown[]>(rowsQuery);
        return {
          kind: "rows",
          columns: result.fields.map(({ name }) => name),
          rows: result.rows.slice(0, ROWS_READ),
          more: result.rows.length > ROWS_READ,
        };
      });
    } catch (error) {
      return { kind: "failed", message: error instanceof Error ? error.message : String(error) };
    }
  }

  /** Runs `read` in a read-only transaction on a connection of its own, rolled back and ended. */
  private async reading<T>(read: (client: Client) => Promise<T>): Promise<T> {
    const client = await this.connections.open();
    try {
      await client.query("BEGIN TRANSACTION READ ONLY");
      await client.query(`SET LOCAL statement_timeout = '${STATEMENT_TIMEOUT}'`);
      return await read(client);
    } finally {
      // Ending the connection rolls back whatever is open, and ends its session with it.
      await client.end();
    }
  }
}

/**
 * The query as a subquery capped one row past `ROWS_READ`, so a cut is told; a trailing semicolon
 * is dropped, and the closing parenthesis is on a line of its own, past a trailing comment.
 */
function capped(sql: string): string {
  const query = sql.trim().replace(/;\s*$/, "");
  return `SELECT * FROM (\n${query}\n) AS query LIMIT ${ROWS_READ + 1}`;
}

async function refusedByTheDatabase(client: Client): Promise<ReadonlySet<string>> {
  const { rows } = await client.query<{ name: string }>(REFUSED_BY_THE_DATABASE);
  return new Set(rows.map(({ name }) => name));
}

async function planOf(client: Client, statement: string): Promise<unknown> {
  const { rows } = await client.query<{ "QUERY PLAN": unknown }>(
    extended(`EXPLAIN (VERBOSE, FORMAT JSON) ${statement}`),
  );
  return rows[0]?.["QUERY PLAN"];
}
