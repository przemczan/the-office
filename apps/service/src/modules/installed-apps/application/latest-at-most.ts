import { setTimeout as sleep } from "node:timers/promises";

/** Saves the latest of what it is given, at once at first and then at most every so often. */
export class LatestAtMost<Value> {
  private readonly ended = new AbortController();
  private latest: { readonly value: Value } | undefined;
  private saving: Promise<void> | undefined;

  constructor(
    private readonly everyMs: number,
    private readonly save: (value: Value) => Promise<void>,
    private readonly onFailure: (error: unknown) => void,
  ) {}

  take(value: Value): void {
    if (this.ended.signal.aborted) return;
    this.latest = { value };
    this.saving ??= this.saveWhileGiven();
  }

  /** Takes nothing more, and waits until the latest is saved. */
  async end(): Promise<void> {
    this.ended.abort();
    await this.saving;
  }

  private async saveWhileGiven(): Promise<void> {
    while (this.latest !== undefined) {
      const { value } = this.latest;
      this.latest = undefined;
      await this.save(value).catch(this.onFailure);
      await sleep(this.everyMs, undefined, { signal: this.ended.signal }).catch(() => undefined);
    }
    this.saving = undefined;
  }
}
