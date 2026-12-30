import { AsyncLocalStorage } from "node:async_hooks";

/** How many queries one unit of work, such as a request, has sent to the pool so far. */
export interface QueryCount {
  queries: number;
}

const currentCount = new AsyncLocalStorage<QueryCount>();

/**
 * Runs `work`, counting in the count it is given each query it asks of the pool, as the pool sends
 * it, a transaction's `begin` and `commit` among them. Work left running counts on, so read the
 * number when the unit of work ends. Only a pool with a query observer counts.
 */
export function startCountingQueries(work: (count: Readonly<QueryCount>) => void): void {
  const count: QueryCount = { queries: 0 };
  currentCount.run(count, work, count);
}

/** The count of the unit of work calling this, if it has one. */
export function queryCountOfCaller(): QueryCount | undefined {
  return currentCount.getStore();
}
