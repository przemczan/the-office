import { Injectable } from "@nestjs/common";
import { FireAlarmService } from "../../../work/index.js";
import { OfficeAlarm } from "../../ports/office-alarm.js";

@Injectable()
export class WorkOfficeAlarm extends OfficeAlarm {
  constructor(private readonly fireAlarm: FireAlarmService) {
    super();
  }

  async isOn(): Promise<boolean> {
    return (await this.fireAlarm.read()).on;
  }
}
