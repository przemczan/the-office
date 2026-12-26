import { Injectable, Optional } from "@nestjs/common";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import { RoutineRuns } from "./routine-runs.js";

const LOOK_EVERY_MS = 30_000;

/** Looks for due runs every 30 seconds and as The Office starts (spec 2.20, Defaults). */
@Injectable()
export class RoutineClock {
  constructor(
    private readonly runs: RoutineRuns,
    private readonly schedule: Schedule,
    @Optional() private readonly testInstance: OfficeTestInstance = OfficeTestInstance.OFF,
  ) {}

  /** Called once The Office has taken up its work, so a test app never runs a Routine by itself. */
  start(): void {
    if (this.testInstance.on) return;
    this.schedule.every("Routines' due runs", LOOK_EVERY_MS, () => this.runs.runDue());
  }
}
