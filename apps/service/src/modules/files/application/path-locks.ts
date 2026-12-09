/**
 * Locks by key within this process (spec §2.17, "Two writers on one file": the writes to one path
 * run one at a time). A holder of several keys takes them in sorted order, so two holders never
 * wait on each other.
 */
export class PathLocks {
  private readonly tails = new Map<string, Promise<void>>();

  async holding<Result>(keys: readonly string[], work: () => Promise<Result>): Promise<Result> {
    const releases: (() => void)[] = [];
    try {
      for (const key of [...new Set(keys)].toSorted()) releases.push(await this.take(key));
      return await work();
    } finally {
      for (const release of releases.toReversed()) release();
    }
  }

  /** Whether any write holds `key` or waits for it, for tests. */
  isHeld(key: string): boolean {
    return this.tails.has(key);
  }

  private async take(key: string): Promise<() => void> {
    const before = this.tails.get(key) ?? Promise.resolve();
    const mine = deferred();
    const tail = before.then(() => mine.promise);
    this.tails.set(key, tail);
    await before;
    return () => {
      mine.resolve();
      if (this.tails.get(key) === tail) this.tails.delete(key);
    };
  }
}

/** A promise and its resolve, as `Promise.withResolvers` (ES2024) gives. */
function deferred(): { promise: Promise<void>; resolve: () => void } {
  const settles: { resolve?: () => void } = {};
  const promise = new Promise<void>((resolve) => {
    settles.resolve = resolve;
  });
  return { promise, resolve: () => settles.resolve?.() };
}
