import type { Query, QueryClient, QueryFunctionContext, QueryKey } from "@tanstack/react-query";

/** The longest a page's reads wait for the event stream's subscription as it opens. */
export const READS_WAIT_AT_MOST_MS = 500;

/**
 * Holds the queries' reads while a signed-in page's event stream first connects, so what they read
 * is read after the subscription and no event between the two is lost. Open, holding nothing, until
 * the stream starts (`hold`); opened again once the subscription is confirmed, the connection
 * failed or stopped, or after `READS_WAIT_AT_MOST_MS`, and then left open until the stream is
 * started anew, as after signing in again.
 *
 * It holds only what goes through a query (`throughReadGate`): a mutation never waits.
 */
export class ReadGate {
  private holding = false;
  private limit: ReturnType<typeof setTimeout> | undefined;
  /** The queries whose read waits, each with what lets it go. */
  private readonly held = new Map<Query, () => void>();

  /** Holds every read that starts from now on, until `open` or the limit. */
  hold(): void {
    this.holding = true;
    clearTimeout(this.limit);
    this.limit = setTimeout(() => this.open(), READS_WAIT_AT_MOST_MS);
  }

  /** Lets the held reads go, and every later one pass. */
  open(): void {
    this.holding = false;
    clearTimeout(this.limit);
    const letGo = [...this.held.values()];
    this.held.clear();
    for (const go of letGo) go();
  }

  /** Whether the query's read waits here, so hasn't been sent. */
  holds(query: Query): boolean {
    return this.held.has(query);
  }

  /** Undefined when the read may go at once; else settles once it may, or fails as it is aborted. */
  passing(query: Query, context: QueryFunctionContext): Promise<void> | undefined {
    if (!this.holding) return undefined;
    // Taken only while held: a query whose signal was taken is cancelled as its last part unmounts.
    const { signal } = context;
    return new Promise((resolve, reject) => {
      const aborted = (): void => {
        this.held.delete(query);
        reject(signal.reason);
      };
      signal.addEventListener("abort", aborted, { once: true });
      this.held.set(query, () => {
        signal.removeEventListener("abort", aborted);
        resolve();
      });
    });
  }
}

/** Has every query of the client read through the gate, and no first read miss a change. */
export function throughReadGate(queryClient: QueryClient, gate: ReadGate): void {
  const firstReads = rereadingFirstReads(queryClient);
  const defaults = queryClient.getDefaultOptions();
  queryClient.setDefaultOptions({
    ...defaults,
    queries: {
      // TanStack Query's one place around every query's function, infinite ones' included. Given a
      // persister it would otherwise take "offlineFirst" as the network mode.
      networkMode: "online",
      ...defaults.queries,
      persister: (queryFn, context, query) => {
        const read = (): unknown => {
          firstReads.started(query);
          return queryFn(context);
        };
        const passing = gate.passing(query, context);
        return passing === undefined ? read() : passing.then(read);
      },
    },
  });
}

/**
 * Reads a query again once its first read ends, when something changed it meanwhile: an event, a
 * change or a subscription. TanStack Query cancels and sends again a read in flight that is made
 * stale only when the query has data already; without any, it would keep the answer, which may be
 * from before the change, as fresh. Only a first read is followed, so a query that changes all the
 * time is read again once, not without end.
 */
function rereadingFirstReads(queryClient: QueryClient): { started(query: Query): void } {
  const changedMeanwhile = new WeakMap<Query, boolean>();
  queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || !changedMeanwhile.has(event.query)) return;
    const { query, action } = event;
    if (action.type === "invalidate" || (action.type === "success" && action.manual === true)) {
      changedMeanwhile.set(query, true);
    } else if (action.type === "success" || action.type === "error") {
      const changed = changedMeanwhile.get(query);
      changedMeanwhile.delete(query);
      // Once this read has wholly ended, so the next one is a read of its own.
      if (changed === true) {
        queueMicrotask(() => {
          void queryClient.invalidateQueries({ predicate: (other) => other === query });
        });
      }
    }
  });
  return {
    started: (query: Query<unknown, Error, unknown, QueryKey>) => {
      if (query.state.data !== undefined) {
        changedMeanwhile.delete(query);
        return;
      }
      // Failed before, it is stale already, and being made stale again would go unnoticed.
      if (query.state.isInvalidated) query.setState({ isInvalidated: false });
      changedMeanwhile.set(query, false);
    },
  };
}
