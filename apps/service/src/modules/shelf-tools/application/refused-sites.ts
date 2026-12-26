import { Injectable, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { recordedSite, type RefusedSite, type SiteRefusals } from "../domain/refused-site.js";
import { ShelfToolRecordChanged } from "../domain/shelf-tool-events.js";
import { anHourBefore, oldestRefusalKept } from "../domain/tool-create.js";
import { RefusedSitesRepository } from "../ports/refused-sites-repository.js";
import { ShelfTools } from "./shelf-tools.js";

export const REFUSED_SITES_SWEEP = "delete old refused sites from the tools' records";
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** The sites tools were refused as they didn't name them (spec §2.19.1, "Checking a request"). */
@Injectable()
export class RefusedSites implements OnModuleInit {
  constructor(
    private readonly tools: ShelfTools,
    private readonly repository: RefusedSitesRepository,
    private readonly events: EventBus,
    private readonly schedule: Schedule,
  ) {}

  onModuleInit(): void {
    this.schedule.daily(REFUSED_SITES_SWEEP, () =>
      this.repository.deleteBefore(oldestRefusalKept(this.schedule.now())),
    );
  }

  /** Keeps an open page's refusal; a background run keeps its own among its requests. */
  async record(refused: Omit<RefusedSite, "at">): Promise<void> {
    const at = this.schedule.now();
    const isNew = await this.repository.refuse(
      { ...refused, site: recordedSite(refused.site), at },
      anHourBefore(at),
    );
    if (isNew) await this.events.publish(new ShelfToolRecordChanged(refused.toolId));
  }

  /** Those of the last 7 days of a tool on the shelf. */
  async lastWeek(toolId: string): Promise<readonly SiteRefusals[]> {
    await this.tools.get(toolId);
    return this.repository.refusedSince(toolId, new Date(this.schedule.now().getTime() - WEEK_MS));
  }
}
