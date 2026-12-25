import { AsyncLocalStorage } from "node:async_hooks";

/**
 * The keys whose lock the running work holds, per KeyedLocks. One storage for them all: on Node 22
 * an AsyncLocalStorage that has run stays enabled for the life of the process, and every promise
 * created after copies its store, so one per KeyedLocks (each service of each Nest app a test
 * boots has its own) piled up thousands and slowed every `await` in the process.
 */
const heldByWork = new AsyncLocalStorage<ReadonlyMap<KeyedLocks, ReadonlySet<string>>>();

/** Called as work starts to wait for a key; returns what is called as the wait ends. */
export type OnWait = () => () => void;

/**
 * Work on one key runs one at a time, in arrival order, within this process. Work run inside work
 * that holds the key's lock runs at once, so a sequence can hold a key throughout.
 */
export class KeyedLocks {
  /** The last work queued for each key, removed once it finishes with nothing behind it. */
  private readonly tails = new Map<string, Promise<void>>();

  /**
   * Runs `work` once everything queued before it for `key` has finished. `onWait` is told of a real
   * wait alone: never for work that holds the key already or finds it free.
   */
  async run<Result>(key: string, work: () => Promise<Result>, onWait?: OnWait): Promise<Result> {
    const heldNow = heldByWork.getStore();
    const holding = heldNow?.get(this) ?? new Set<string>();
    if (holding.has(key)) return work();
    const previous = this.tails.get(key);
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    const tail = (previous ?? Promise.resolve()).then(() => released);
    this.tails.set(key, tail);
    const waited = previous && onWait?.();
    await previous;
    waited?.();
    try {
      const holdingKey = new Map(heldNow).set(this, new Set([...holding, key]));
      return await heldByWork.run(holdingKey, work);
    } finally {
      release();
      if (this.tails.get(key) === tail) this.tails.delete(key);
    }
  }

  /**
   * Runs `work` holding the lock of every key, taken one at a time in sorted order, so two runs
   * whose keys overlap never wait for each other in a circle.
   */
  runAll<Result>(keys: readonly string[], work: () => Promise<Result>): Promise<Result> {
    const sorted = [...new Set(keys)].toSorted();
    const holding = sorted.reduceRight<() => Promise<Result>>(
      (inner, key) => () => this.run(key, inner),
      work,
    );
    return holding();
  }

  /**
   * Runs `work` as `run` does, but as work holding none of these locks: for a callback that work
   * holding the lock set up and that fires later, which would otherwise inherit the held keys
   * through its async context and skip the queue.
   */
  runDetached<Result>(key: string, work: () => Promise<Result>): Promise<Result> {
    const heldNow = heldByWork.getStore();
    if (!heldNow?.has(this)) return this.run(key, work);
    const heldByOthers = new Map(heldNow);
    heldByOthers.delete(this);
    return heldByWork.run(heldByOthers, () => this.run(key, work));
  }

  /** Whether work on `key` runs or waits now; which work it is isn't known. */
  isHeld(key: string): boolean {
    return this.tails.has(key);
  }
}
