import { Injectable, type OnModuleInit } from "@nestjs/common";
import { routineScheduleWords } from "@the-office/contracts";
import { ProjectRoutineLines } from "../../../projects/index.js";
import { Routines } from "../../application/routines.js";

/** Gives Projects each Project's Routines, which `list_projects` names, as the module starts. */
@Injectable()
export class ProjectRoutinesRegistration implements OnModuleInit {
  constructor(
    private readonly lines: ProjectRoutineLines,
    private readonly routines: Routines,
  ) {}

  onModuleInit(): void {
    this.lines.register(async (projectId) =>
      (await this.routines.keptOf(projectId)).map(({ id, title, onSince, schedule }) => ({
        id,
        title,
        on: onSince !== undefined,
        schedule: routineScheduleWords(schedule),
      })),
    );
  }
}
