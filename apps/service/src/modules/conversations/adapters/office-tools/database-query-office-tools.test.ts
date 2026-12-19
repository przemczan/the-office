import { describe, expect, it } from "vitest";
import { RUN_EVERY_CALL, anOfficeToolCall } from "../../../engine/index.fixtures.js";
import { OfficeToolRegistry } from "../../../engine/index.js";
import { QUERY_DATABASE_TOOL } from "../../domain/session-instructions.js";
import {
  DatabaseReading,
  ROWS_READ,
  type DatabaseQueryOutcome,
  type ReadableTable,
} from "../../ports/database-reading.js";
import { DatabaseQueryOfficeTools } from "./database-query-office-tools.js";

class ReadingForTests extends DatabaseReading {
  readonly queries: string[] = [];

  constructor(private readonly outcome: DatabaseQueryOutcome) {
    super();
  }

  tables(): Promise<readonly ReadableTable[]> {
    return Promise.resolve([
      { name: "tasks", columns: [{ name: "id", type: "text" }] },
      { name: "threads", columns: [] },
    ]);
  }

  query(sql: string): Promise<DatabaseQueryOutcome> {
    this.queries.push(sql);
    return Promise.resolve(this.outcome);
  }
}

function setup(outcome: DatabaseQueryOutcome = { kind: "failed", message: "unused" }) {
  const registry = new OfficeToolRegistry();
  const database = new ReadingForTests(outcome);
  new DatabaseQueryOfficeTools(registry, database).onModuleInit();
  const [tool] = registry.named([QUERY_DATABASE_TOOL], RUN_EVERY_CALL);
  if (!tool) throw new Error("query_database is not registered.");
  const call = (input: { table?: string; sql?: string }) =>
    tool.run(input, anOfficeToolCall("session-1"));
  return { call, database };
}

describe("the query_database tool", () => {
  it("lists the readable tables with no argument, and one's columns by its name", async () => {
    const { call } = setup();

    expect((await call({})).text).toContain("tasks, threads");
    expect(await call({ table: "tasks" })).toEqual({ text: "tasks:\n- id text", isError: false });
    expect(await call({ table: "users" })).toMatchObject({ isError: true });
  });

  it("answers the rows under their columns, values as text, and says when there are more", async () => {
    const { call, database } = setup({
      kind: "rows",
      columns: ["id", "made", "data", "note"],
      rows: [["t1", new Date("2026-12-01T10:00:00Z"), { a: 1 }, null]],
      more: true,
    });

    const result = await call({ sql: " SELECT * FROM tasks " });

    expect(database.queries).toEqual(["SELECT * FROM tasks"]);
    expect(result).toEqual({
      text: [
        `The first ${ROWS_READ} rows; the query has more: narrow it or add LIMIT and OFFSET.`,
        "id | made | data | note",
        't1 | 2026-12-01T10:00:00.000Z | {"a":1} | NULL',
      ].join("\n"),
      isError: false,
    });
  });

  it("answers a refused query with every reason, as an error", async () => {
    const { call } = setup({ kind: "refused", reasons: ["It reads users.", "It calls pg_sleep."] });

    expect(await call({ sql: "SELECT pg_sleep(1) FROM users" })).toEqual({
      text: "The Office doesn't run this query:\n- It reads users.\n- It calls pg_sleep.",
      isError: true,
    });
  });
});
