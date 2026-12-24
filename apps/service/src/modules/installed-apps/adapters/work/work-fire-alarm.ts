import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../../platform/events/event-bus.js";
import { AlarmSounded, FireAlarmService } from "../../../work/index.js";
import { OfficeFireAlarm } from "../../ports/office-fire-alarm.js";

/** The fire alarm from Work's `FireAlarmService`. */
@Injectable()
export class WorkFireAlarm extends OfficeFireAlarm {
  constructor(
    private readonly alarm: FireAlarmService,
    private readonly events: EventBus,
  ) {
    super();
  }

  async isOn(): Promise<boolean> {
    return (await this.alarm.read()).on;
  }

  onSoundedAsap(listener: () => void): void {
    this.events.subscribe(AlarmSounded, ({ way }) => {
      if (way === "asap") listener();
    });
  }
}
