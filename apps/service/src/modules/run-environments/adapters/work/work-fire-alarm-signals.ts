import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../../platform/events/event-bus.js";
import { AlarmSounded, AllClearGiven, FireAlarmService } from "../../../work/index.js";
import { FireAlarmSignals } from "../../ports/fire-alarm-signals.js";

/** The fire alarm as Work keeps it. */
@Injectable()
export class WorkFireAlarmSignals extends FireAlarmSignals {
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

  onAllClear(listener: () => void): void {
    this.events.subscribe(AllClearGiven, listener);
  }
}
