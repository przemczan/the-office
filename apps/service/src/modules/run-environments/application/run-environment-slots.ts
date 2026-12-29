import { Injectable } from "@nestjs/common";
import { RunEnvironmentSettings } from "../ports/run-environment-settings.js";

interface Waiter {
  readonly taskId: string;
  readonly resolve: () => void;
}

/** A Shared cache's fill in a slot nobody needs, and how it is told to stop. */
interface Guest {
  readonly id: string;
  readonly giveWay: () => void;
}

/**
 * Run environments at once (spec §5.5, "Limits"): a Task's run environment holds a slot while it
 * is running, and one that would pass the setting waits, first come first served, until a slot is
 * released. Kept in memory: at start no run environment is running (the startup sweep stops them).
 * A Shared cache's fill borrows a slot that is free (`borrow`) and is never counted as holding one:
 * whoever takes it finds it free, and the fill is told to stop.
 */
@Injectable()
export class RunEnvironmentSlots {
  private readonly holders = new Set<string>();
  private readonly waiting: Waiter[] = [];
  private readonly listeners = new Set<() => void>();
  private guest: Guest | undefined;

  constructor(private readonly settings: RunEnvironmentSettings) {}

  /**
   * Takes a slot for the Task, at once when it holds one already or one is free; else calls
   * `onWaiting` and waits for its turn. A stop while waiting gives up its place and throws.
   */
  async take(taskId: string, onWaiting: () => void, signal?: AbortSignal): Promise<void> {
    if (this.holders.has(taskId)) return;
    signal?.throwIfAborted();
    const limit = await this.limit();
    if (this.waiting.length === 0 && this.holders.size < limit) {
      this.holders.add(taskId);
      this.sendGuestAway(limit);
      return;
    }
    onWaiting();
    await new Promise<void>((resolve, reject) => {
      const waiter: Waiter = {
        taskId,
        resolve: () => {
          signal?.removeEventListener("abort", stop);
          resolve();
        },
      };
      const stop = (): void => {
        this.waiting.splice(this.waiting.indexOf(waiter), 1);
        reject(signal?.reason instanceof Error ? signal.reason : new Error("Stopped."));
      };
      if (signal?.aborted) {
        reject(signal.reason instanceof Error ? signal.reason : new Error("Stopped."));
        return;
      }
      signal?.addEventListener("abort", stop, { once: true });
      this.waiting.push(waiter);
      this.changed();
    });
  }

  /** Frees the Task's slot, if it holds one, for the first one waiting. */
  async release(taskId: string): Promise<void> {
    if (!this.holders.delete(taskId)) return;
    await this.admitWaiting();
  }

  /**
   * Hands the free slots to the waiting, first come first served: after a release, or once
   * Settings raised the limit. A lowered limit takes no slot away; new ones wait until fewer hold one.
   */
  async admitWaiting(): Promise<void> {
    const limit = await this.limit();
    while (this.holders.size < limit) {
      const next = this.waiting.shift();
      if (next === undefined) break;
      this.holders.add(next.taskId);
      next.resolve();
    }
    this.sendGuestAway(limit);
    this.changed();
  }

  /**
   * Lends `id` a slot that is free and nobody waits for, without waiting for one; answers whether
   * it did. One is lent at a time. `giveWay` is called once, as the slot is taken back for another.
   */
  async borrow(id: string, giveWay: () => void): Promise<boolean> {
    const limit = await this.limit();
    if (this.guest || this.waiting.length > 0 || this.holders.size >= limit) return false;
    this.guest = { id, giveWay };
    return true;
  }

  /** Gives a borrowed slot back; nothing when it was taken back already. */
  giveBack(id: string): void {
    if (this.guest?.id === id) this.guest = undefined;
  }

  /**
   * What keeps `id` from a slot it would have at once: whoever waits first, else, with none free,
   * whoever took one last. Undefined while there is one for it, its own included.
   */
  async takenFrom(id: string): Promise<string | undefined> {
    const waiter = this.waiting.find(({ taskId }) => taskId !== id);
    if (waiter) return waiter.taskId;
    if (this.holders.has(id) || this.holders.size < (await this.limit())) return undefined;
    return [...this.holders].at(-1);
  }

  /** Told when one begins to wait, a slot is freed or the limit may have changed. */
  onChange(listener: () => void): void {
    this.listeners.add(listener);
  }

  /** How many run environments hold a slot now: those Run environments at once counts. */
  inUse(): number {
    return this.holders.size;
  }

  holds(taskId: string): boolean {
    return this.holders.has(taskId);
  }

  private sendGuestAway(limit: number): void {
    if (this.guest === undefined || this.holders.size < limit) return;
    const { giveWay } = this.guest;
    this.guest = undefined;
    giveWay();
  }

  private changed(): void {
    for (const listener of this.listeners) listener();
  }

  private async limit(): Promise<number> {
    return (await this.settings.read()).runEnvironmentsAtOnce;
  }
}
