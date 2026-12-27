import { Injectable } from "@nestjs/common";

type RefusalOfStart = (toolId: string) => Promise<string | undefined>;

/**
 * Where the ruling step finds whether a Shelf tool used its tokens for today, so nobody starts new
 * work in a Thread it started (spec 2.19.1 › The daily token limit). The Tool shelf fills it, as it
 * keeps the tools' limits.
 */
@Injectable()
export class ToolDayLimit {
  private refusal: RefusalOfStart | undefined;

  limitWith(refusal: RefusalOfStart): void {
    this.refusal = refusal;
  }

  /** Why nothing new starts for the tool today, in words; undefined while it may. */
  async refusalOfStart(toolId: string): Promise<string | undefined> {
    return this.refusal?.(toolId);
  }
}
