import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../../platform/events/event-bus.js";
import { AlarmSounded, AllClearGiven, FireAlarmService } from "../../../work/index.js";
import { ExperimentFireAlarm } from "../../ports/experiment-fire-alarm.js";

@Injectable()
export class WorkExperimentFireAlarm extends ExperimentFireAlarm {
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
    this.events.subscribe(AllClearGiven, () => listener());
  }
}
