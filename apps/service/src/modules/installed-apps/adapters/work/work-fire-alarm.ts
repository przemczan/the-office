import { Injectable } from "@nestjs/common";
import { FireAlarmService } from "../../../work/index.js";
import { OfficeFireAlarm } from "../../ports/office-fire-alarm.js";

/** The fire alarm from Work's `FireAlarmService`. */
@Injectable()
export class WorkFireAlarm extends OfficeFireAlarm {
  constructor(private readonly alarm: FireAlarmService) {
    super();
  }

  async isOn(): Promise<boolean> {
    return (await this.alarm.read()).on;
  }
}
