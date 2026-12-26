import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import { CORE_AREA, OfficeToolRegistry, type OfficeTool } from "../../../engine/index.js";
import { RoutineRuns } from "../../application/routine-runs.js";
import { Routines } from "../../application/routines.js";
import { routineLine, routineRecord } from "../routine-words.js";
import { answered } from "../office-actions/routine-tool-answers.js";
import { officeTimeZone } from "../office-time-zone.js";

export const LIST_ROUTINES = "list_routines";
export const READ_ROUTINE = "read_routine";

const LIST_INPUT = z.object({
  projectId: z.string().min(1).describe("The Project's id, as list_projects gives it."),
});
const READ_INPUT = z.object({
  routineId: z.uuid().describe("The Routine's id, as list_routines or list_projects gives it."),
});

/** The Office tools every session reads Routines with (spec §2.20, "Who may do what"). */
@Injectable()
export class RoutineOfficeTools implements OnModuleInit {
  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly routines: Routines,
    private readonly runs: RoutineRuns,
  ) {}

  onModuleInit(): void {
    this.registry.register(this.listRoutines());
    this.registry.register(this.readRoutine());
  }

  private listRoutines(): OfficeTool<typeof LIST_INPUT> {
    return {
      name: LIST_ROUTINES,
      area: CORE_AREA,
      description:
        "Lists a Project's Routines, its Task templates with a schedule, by title: each one's id, whether it is On and confirmed, its schedule, when it is next due and its last run's result.",
      input: LIST_INPUT,
      run: ({ projectId }) =>
        answered(async () => {
          const routines = await this.routines.listOf(projectId);
          if (routines.length === 0) return "The Project has no Routine.";
          return [
            `Schedules are on the office's clock (${officeTimeZone()}).`,
            ...routines.map(routineLine),
          ].join("\n");
        }),
    };
  }

  private readRoutine(): OfficeTool<typeof READ_INPUT> {
    return {
      name: READ_ROUTINE,
      area: CORE_AREA,
      description:
        "Reads a Routine whole: its Description, Plan with its files to change, Definition of Done, Kind, priority, Pipeline, schedule with its next due times, usage cap, publishing choice and Auto mode, who confirmed it, why it can't be switched on or can't run now, and its runs with their results.",
      input: READ_INPUT,
      run: ({ routineId }) =>
        answered(async () =>
          routineRecord(
            await this.routines.read(routineId),
            await this.runs.listOf(routineId),
            officeTimeZone(),
          ),
        ),
    };
  }
}
