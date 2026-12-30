import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type { Pool, QueryResult } from "pg";
import { afterEach, describe, expect, it } from "vitest";
import { testDatabaseUrl } from "../../../test/test-database.js";
import { createDatabasePool, type DatabaseQueryObserver } from "./database-pool.js";
import { startCountingQueries, type QueryCount } from "./query-count.js";

interface Observed {
  readonly text: string;
  readonly durationMs: number;
  readonly waitingCount: number;
  readonly callStack: () => string | undefined;
}

class CollectingObserver implements DatabaseQueryObserver {
  readonly queries: Observed[] = [];

  recordQuery(
    text: string,
    durationMs: number,
    waitingCount: number,
    callStack: () => string | undefined,
  ): void {
    this.queries.push({ text, durationMs, waitingCount, callStack });
  }

  texts(): string[] {
    return this.queries.map(({ text }) => text);
  }
}

/** Runs `work` as a request does, with a count of its own, and answers it once `work` is done. */
async function countOf(work: () => Promise<unknown>): Promise<number> {
  let counted: { count: Readonly<QueryCount>; done: Promise<unknown> } | undefined;
  startCountingQueries((count) => {
    counted = { count, done: work() };
  });
  await counted?.done;
  return counted?.count.queries ?? Number.NaN;
}

/** The pool's connections, which every query past them waits for. */
const POOL_SIZE = 10;

let pool: Pool | undefined;

afterEach(async () => {
  await pool?.end();
  pool = undefined;
});

function observedPool(): { pool: Pool; observer: CollectingObserver } {
  const observer = new CollectingObserver();
  pool = createDatabasePool(testDatabaseUrl(), observer);
  return { pool, observer };
}

describe("createDatabasePool with a query observer", () => {
  it("tells each of Drizzle's queries once, in a transaction too, with its duration", async () => {
    const { pool: observed, observer } = observedPool();
    const database = drizzle({ client: observed });

    await database.execute(sql`select pg_sleep(0.02), ${1}::int as one`);
    await database.transaction(async (transaction) => {
      await transaction.execute(sql`select 2 as two`);
    });

    expect(observer.texts()).toEqual([
      "select pg_sleep(0.02), $1::int as one",
      "begin",
      "select 2 as two",
      "commit",
    ]);
    expect(observer.queries[0]?.durationMs).toBeGreaterThanOrEqual(15);
  });

  it("tells the pool's own queries, by promise, by callback and by query config, failed ones too", async () => {
    const { pool: observed, observer } = observedPool();

    await observed.query("select 1");
    await observed.query({ text: "select $1::int", values: [2] });
    await new Promise<QueryResult>((resolve, reject) => {
      observed.query("select 3", [], (error, result) => (error ? reject(error) : resolve(result)));
    });
    await expect(observed.query("select * from no_such_table")).rejects.toThrow(/no_such_table/);
    const client = await observed.connect();
    try {
      await client.query("select 4");
    } finally {
      client.release();
    }

    expect(observer.texts()).toEqual([
      "select 1",
      "select $1::int",
      "select 3",
      "select * from no_such_table",
      "select 4",
    ]);
  });

  it("tells the stack of each query's call, the pool's own queries' and a held client's", async () => {
    const { pool: observed, observer } = observedPool();
    async function readByPool(): Promise<void> {
      await observed.query("select 1");
    }
    async function readOnClient(): Promise<void> {
      const client = await observed.connect();
      try {
        await client.query("select 2");
      } finally {
        client.release();
      }
    }

    await readByPool();
    await readOnClient();

    expect(observer.queries.map(({ callStack }) => callStack())).toEqual([
      expect.stringContaining("readByPool"),
      expect.stringContaining("readOnClient"),
    ]);
  });

  it("answers each query and releases its client when the observer throws", async () => {
    const throwing: DatabaseQueryObserver = {
      recordQuery() {
        throw new Error("the observer failed");
      },
    };
    pool = createDatabasePool(testDatabaseUrl(), throwing);
    const observed = pool;

    // More queries than the pool's 10 connections: one left unreleased would hang the rest.
    const answers = await Promise.all(
      Array.from({ length: 12 }, (_, index) => observed.query("select $1::int as n", [index])),
    );
    const byCallback = await new Promise<QueryResult>((resolve, reject) => {
      observed.query("select 3", [], (error, result) => (error ? reject(error) : resolve(result)));
    });

    expect(answers.map(({ rows }) => rows[0])).toEqual(
      Array.from({ length: 12 }, (_, index) => ({ n: index })),
    );
    expect(byCallback.rowCount).toBe(1);
    expect(observed.idleCount).toBe(observed.totalCount);
  });

  it("counts each query for the caller who asked for it, also when another's release hands it its connection", async () => {
    const { pool: observed } = observedPool();
    const database = drizzle({ client: observed });
    // Each holds a connection through `begin`, a wait and `commit`; the rest queue behind them.
    const holding = Array.from({ length: POOL_SIZE }, () =>
      countOf(() =>
        database.transaction(async (transaction) => {
          await transaction.execute(sql`select pg_sleep(0.05)`);
        }),
      ),
    );
    const waiting = Array.from({ length: 20 }, (_, index) =>
      countOf(async () => {
        for (let query = 0; query <= index % 4; query += 1) await observed.query("select 1");
      }),
    );
    const holdingAfterAWait = countOf(() =>
      database.transaction((transaction) => transaction.execute(sql`select 2`)),
    );
    expect(observed.waitingCount).toBeGreaterThan(0);

    expect(await Promise.all(holding)).toEqual(Array.from({ length: POOL_SIZE }, () => 3));
    expect(await Promise.all(waiting)).toEqual(
      Array.from({ length: 20 }, (_, index) => (index % 4) + 1),
    );
    expect(await holdingAfterAWait).toBe(3);
  });

  it("tells a query's wait for its connection in its duration, a held client's once, in its first query's", async () => {
    const { pool: observed, observer } = observedPool();
    const held = await Promise.all(Array.from({ length: POOL_SIZE }, () => observed.connect()));
    const queried = observed.query("select 'queried'");
    const connected = observed.connect();
    await new Promise((resolve) => setTimeout(resolve, 100));
    for (const client of held) client.release();
    await queried;
    const client = await connected;
    try {
      await client.query("select 'first'");
      await client.query("select 'second'");
    } finally {
      client.release();
    }
    await observed.query("select 'after'");

    const durationOf = (text: string) =>
      observer.queries.find((query) => query.text === `select '${text}'`)?.durationMs;
    expect(durationOf("queried")).toBeGreaterThanOrEqual(90);
    expect(durationOf("first")).toBeGreaterThanOrEqual(90);
    expect(durationOf("second")).toBeLessThan(90);
    expect(durationOf("after")).toBeLessThan(90);
  });

  it("tells how many queries waited for a connection", async () => {
    const { pool: observed, observer } = observedPool();

    // The pool has 10 connections; the queries past them wait for one.
    await Promise.all(Array.from({ length: 14 }, () => observed.query("select pg_sleep(0.05)")));

    expect(observer.queries).toHaveLength(14);
    expect(Math.max(...observer.queries.map(({ waitingCount }) => waitingCount))).toBeGreaterThan(
      0,
    );
  });
});
