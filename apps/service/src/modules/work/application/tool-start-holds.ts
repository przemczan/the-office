import { Injectable } from "@nestjs/common";
import type { ToolStartHold } from "../domain/queue.js";

/** What holds the Tasks a tool queued now, by the tool's id; undefined for nothing. */
export type ToolStartHoldLookup = (toolId: string) => Promise<ToolStartHold | undefined>;

/**
 * What a Shelf tool's daily token limit holds in the queue (spec 2.19.1, "The daily token limit"),
 * looked up by the Tool shelf, which counts the tokens and registers the lookup as it starts: it
 * starts Tasks through Work, so Work can't ask it directly (the module template's registry).
 */
@Injectable()
export class ToolStartHolds {
  private lookup: ToolStartHoldLookup | undefined;

  register(lookup: ToolStartHoldLookup): void {
    this.lookup = lookup;
  }

  /**
   * The hold of each of the tools that has one. Throws when nothing is registered: a tool queued a
   * Task, so taking an unknown answer as "none" would start it past the tool's limit.
   */
  async of(toolIds: ReadonlySet<string>): Promise<ReadonlyMap<string, ToolStartHold>> {
    const holds = new Map<string, ToolStartHold>();
    for (const toolId of toolIds) {
      if (!this.lookup) throw new Error("No lookup of what holds a tool's Tasks is registered.");
      const hold = await this.lookup(toolId);
      if (hold) holds.set(toolId, hold);
    }
    return holds;
  }
}
