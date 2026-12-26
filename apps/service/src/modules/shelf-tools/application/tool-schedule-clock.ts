import { Injectable, Optional } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import { ShelfToolChanged } from "../domain/shelf-tool-events.js";
import { BackgroundRepository } from "../ports/background-repository.js";

const LOOK_EVERY_MS = 30_000;

/** Looks for the tools' due times every 30 seconds and as The Office starts (spec §2.19.1, "Schedule"). */
@Injectable()
export class ToolScheduleClock {
  constructor(
    private readonly background: BackgroundRepository,
    private readonly events: EventBus,
    private readonly schedule: Schedule,
    @Optional() private readonly testInstance: OfficeTestInstance = OfficeTestInstance.OFF,
  ) {}

  /** Called once The Office has taken up its work, so a test app never runs a tool by itself. */
  start(): void {
    if (this.testInstance.on) return;
    this.schedule.every("Shelf tools' due times", LOOK_EVERY_MS, () => this.look());
  }

  /** Each tool has a new next due time, and `ToolRuns` starts what waits as it hears of the change. */
  async look(): Promise<void> {
    for (const toolId of await this.background.keepDueTimes(this.schedule.now())) {
      await this.events.publish(new ShelfToolChanged(toolId));
    }
  }
}
