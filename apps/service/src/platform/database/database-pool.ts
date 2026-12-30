import { Logger } from "@nestjs/common";
import { Pool, type PoolClient } from "pg";
import { captureCall, captureDrizzleCalls, drizzleCall } from "./drizzle-calls.js";
import { queryCountOfCaller, type QueryCount } from "./query-count.js";

export const DATABASE_POOL = Symbol("DatabasePool");

/** The optional observer of every query the pool runs, bound with this token (System health's recorder). */
export const DATABASE_QUERY_OBSERVER = Symbol("DatabaseQueryObserver");

/** Told each query the pool ran once it ends, failed or not. */
export interface DatabaseQueryObserver {
  /**
   * `durationMs` includes the wait for a connection; a held client's is in its first query's.
   * `waitingCount` is how many queries waited for one of the pool's connections as it started;
   * `callStack` answers the stack of the call that ran it, formatted only when called.
   */
  recordQuery(
    text: string,
    durationMs: number,
    waitingCount: number,
    callStack: () => string | undefined,
  ): void;
}

// Bounds every wait for a connection, so a health check reports a stopped database instead of hanging.
const CONNECTION_TIMEOUT_MILLISECONDS = 5_000;

export function createDatabasePool(url: string, observer?: DatabaseQueryObserver): Pool {
  const pool = new Pool({
    connectionString: url,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MILLISECONDS,
  });
  // An idle client dropped by a Postgres restart emits "error" on the pool; unhandled, it ends the process.
  const logger = new Logger("Database");
  pool.on("error", (error) => logger.warn(`An idle database connection failed: ${error.message}`));
  if (observer) observeQueries(pool, observer, logger);
  return pool;
}

type Query = (...args: unknown[]) => unknown;

/** The call of the query being sent: where Drizzle built it, else the caller of the pool. */
function queryCall(): Error {
  return drizzleCall() ?? captureCall();
}

/** Who asked for the query `pool.query` sends from `connect`'s callback, captured at the call. */
interface CarriedCall {
  readonly call: Error;
  readonly count: QueryCount | undefined;
}

/**
 * Wraps the pool's `connect` so every client it hands out has its `query` timed, once per client.
 * `pool.query` takes a client through `connect` too, so this one place times both its queries and
 * those on a client a transaction holds, each once. A query's time includes the wait for its
 * connection, from the call of `connect`: a client held for more than one query gives its wait to
 * the first sent on it. An observer that throws is logged, never let through: it runs before the
 * query's callback and in its promise's `finally`, where it would leave the pool's client
 * unreleased or fail the query.
 * Each query's call is captured as it is made, its stack formatted only if the observer asks: the
 * call that built a Drizzle query (`drizzle-calls.ts`), else the pool's own caller. `pool.query`
 * sends its query from `connect`'s callback, so its call is captured at `connect` and carried to
 * the client's `query`. The caller's query count (`query-count.ts`) is carried with it: a client
 * another request releases runs that callback in the other request's async context.
 */
function observeQueries(pool: Pool, observer: DatabaseQueryObserver, logger: Logger): void {
  captureDrizzleCalls(logger);
  const observed = new WeakSet<PoolClient>();
  const carriedCalls = new WeakMap<PoolClient, CarriedCall>();
  /** How long each client handed out was waited for, until its first query takes it. */
  const waits = new WeakMap<PoolClient, number>();
  const connect = pool.connect.bind(pool) as (
    callback?: (error: Error | undefined, client: PoolClient | undefined, done: unknown) => void,
  ) => Promise<PoolClient> | undefined;
  const observe = (client: PoolClient | undefined): void => {
    if (!client || observed.has(client)) return;
    observed.add(client);
    const query = client.query.bind(client) as Query;
    (client as { query: Query }).query = (...args: unknown[]) => {
      const waitingCount = pool.waitingCount;
      const { call, count } = carriedCalls.get(client) ?? {
        call: queryCall(),
        count: queryCountOfCaller(),
      };
      carriedCalls.delete(client);
      const waitedMs = waits.get(client) ?? 0;
      waits.delete(client);
      if (count) count.queries += 1;
      return timed(query, args, (durationMs) => {
        try {
          observer.recordQuery(
            textOf(args[0]),
            waitedMs + durationMs,
            waitingCount,
            () => call.stack,
          );
        } catch (error) {
          logger.warn(`A query's duration wasn't recorded: ${String(error)}`);
        }
      });
    };
  };
  (pool as { connect: unknown }).connect = (
    callback?: (error: Error | undefined, client: PoolClient | undefined, done: unknown) => void,
  ) => {
    const askedAt = performance.now();
    if (typeof callback === "function") {
      const carried: CarriedCall = { call: queryCall(), count: queryCountOfCaller() };
      return connect((error, client, done) => {
        observe(client);
        if (client) {
          waits.set(client, performance.now() - askedAt);
          carriedCalls.set(client, carried);
        }
        try {
          callback(error, client, done);
        } finally {
          if (client) carriedCalls.delete(client);
        }
      });
    }
    return connect()?.then((client) => {
      observe(client);
      waits.set(client, performance.now() - askedAt);
      return client;
    });
  };
}

/** The statement a query was given: its text, or a query config's `text`. */
function textOf(statement: unknown): string {
  if (typeof statement === "string") return statement;
  if (typeof statement === "object" && statement !== null && "text" in statement) {
    const { text } = statement;
    if (typeof text === "string") return text;
  }
  return "";
}

/**
 * Runs `query` with `args`, telling `ended` its duration however it answers: by a callback
 * argument, by a query config's `callback`, by a submittable's `end` or `error` event, or by the
 * promise it returns. Its answer and failure reach the caller unchanged.
 */
function timed(query: Query, args: unknown[], ended: (durationMs: number) => void): unknown {
  const startedAt = performance.now();
  let told = false;
  const tell = (): void => {
    if (told) return;
    told = true;
    ended(performance.now() - startedAt);
  };
  const callbackAt = args.findLastIndex((arg) => typeof arg === "function");
  const callback = args[callbackAt];
  if (typeof callback === "function") {
    const withTiming = [...args];
    withTiming[callbackAt] = (...answer: unknown[]) => {
      tell();
      return (callback as Query)(...answer);
    };
    return query(...withTiming);
  }
  const [statement, ...rest] = args;
  if (typeof statement === "object" && statement !== null) {
    if ("submit" in statement && typeof statement.submit === "function") {
      if ("once" in statement && typeof statement.once === "function") {
        statement.once("end", tell);
        statement.once("error", tell);
      }
      return query(...args);
    }
    if ("callback" in statement && typeof statement.callback === "function") {
      const configCallback = statement.callback as Query;
      return query(
        {
          ...statement,
          callback: (...answer: unknown[]) => {
            tell();
            return configCallback(...answer);
          },
        },
        ...rest,
      );
    }
  }
  const answer = query(...args);
  if (answer instanceof Promise) return answer.finally(tell);
  tell();
  return answer;
}
