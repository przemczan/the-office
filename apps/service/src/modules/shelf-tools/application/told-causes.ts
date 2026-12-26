import { Injectable } from "@nestjs/common";
import { Schedule } from "../../../platform/schedule/schedule.js";

/** How long what an open page creates counts as set off by the events it was told of. */
export const TOLD_CAUSES_MS = 60_000;

/**
 * The tools behind the events each tool's open pages were told of lately (spec §2.19, "Loops"). A page
 * doesn't say what made it create something, so all of them count.
 */
@Injectable()
export class ToldCauses {
  /** For each tool, the tools behind its events, each until when it counts. */
  private readonly untilByTool = new Map<string, Map<string, number>>();

  constructor(private readonly schedule: Schedule) {}

  told(toolId: string, causes: readonly string[]): void {
    if (causes.length === 0) return;
    const until = this.schedule.now().getTime() + TOLD_CAUSES_MS;
    const counted = this.untilByTool.get(toolId) ?? new Map<string, number>();
    for (const cause of causes) counted.set(cause, until);
    this.untilByTool.set(toolId, counted);
  }

  of(toolId: string): readonly string[] {
    const now = this.schedule.now().getTime();
    const lately = [...(this.untilByTool.get(toolId) ?? [])].filter(([, until]) => until > now);
    if (lately.length === 0) this.untilByTool.delete(toolId);
    else this.untilByTool.set(toolId, new Map(lately));
    return lately.map(([cause]) => cause);
  }
}
