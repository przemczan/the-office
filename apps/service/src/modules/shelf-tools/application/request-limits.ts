import { REQUESTS_A_MINUTE, REQUESTS_AT_ONCE } from "../domain/internet-limits.js";
import { ToolCallRefused } from "../domain/tool-call.js";

const MINUTE_MS = 60_000;

/** Holds each tool to its requests at once and a minute, counted in memory from a start of The Office. */
export class RequestLimits {
  private readonly running = new Map<string, number>();
  private readonly startedAt = new Map<string, readonly number[]>();

  constructor(private readonly now: () => Date) {}

  /** Runs `send` as one of the tool's requests, or refuses it past a limit. */
  async within<Answer>(toolId: string, send: () => Promise<Answer>): Promise<Answer> {
    this.start(toolId);
    try {
      return await send();
    } finally {
      const left = (this.running.get(toolId) ?? 1) - 1;
      if (left > 0) this.running.set(toolId, left);
      else this.running.delete(toolId);
    }
  }

  private start(toolId: string): void {
    const now = this.now().getTime();
    const running = this.running.get(toolId) ?? 0;
    if (running >= REQUESTS_AT_ONCE) {
      throw new ToolCallRefused(
        "limit",
        `A tool sends at most ${REQUESTS_AT_ONCE} requests at once.`,
      );
    }
    const lastMinute = (this.startedAt.get(toolId) ?? []).filter((at) => at > now - MINUTE_MS);
    if (lastMinute.length >= REQUESTS_A_MINUTE) {
      throw new ToolCallRefused(
        "limit",
        `A tool sends at most ${REQUESTS_A_MINUTE} requests a minute.`,
      );
    }
    this.startedAt.set(toolId, [...lastMinute, now]);
    this.running.set(toolId, running + 1);
  }
}
