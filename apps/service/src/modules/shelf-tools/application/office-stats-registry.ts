import { Injectable } from "@nestjs/common";
import {
  OfficeStats,
  type FiguresOverTime,
  type OverTimeQuery,
  type ReadProjects,
  type WeekFigures,
} from "../ports/office-records.js";

/**
 * The figures of Stats, given by Telemetry as The Office starts through the composition root:
 * Telemetry reads Notifications' day figures, and Notifications reads the Tool shelf, so the shelf
 * can't ask it directly (the module template's registry).
 */
@Injectable()
export class OfficeStatsRegistry extends OfficeStats {
  private registered: OfficeStats | undefined;

  register(source: OfficeStats): void {
    this.registered = source;
  }

  thisWeek(projects: ReadProjects): Promise<WeekFigures> {
    return this.source().thisWeek(projects);
  }

  overTime(query: OverTimeQuery, projects: ReadProjects): Promise<FiguresOverTime | undefined> {
    return this.source().overTime(query, projects);
  }

  private source(): OfficeStats {
    if (!this.registered) throw new Error("No Stats are registered with the Tool shelf.");
    return this.registered;
  }
}
