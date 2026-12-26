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

  onSoundedAsap(listener: (hardStopAt: Date) => void): void {
    this.events.subscribe(AlarmSounded, ({ way, hardStopAt, occurredAt }) => {
      if (way === "asap") listener(hardStopAt ?? occurredAt);
    });
  }

  onAllClear(listener: () => void): void {
    this.events.subscribe(AllClearGiven, () => listener());
  }
}
