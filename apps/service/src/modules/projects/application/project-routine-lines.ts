import { Injectable, Logger } from "@nestjs/common";

/** One of a Project's Routines, as the Project's record (`list_projects`) names it. */
export interface ProjectRoutineLine {
  readonly id: string;
  readonly title: string;
  readonly on: boolean;
  /** Its schedule in words, such as "Every Monday, 06:00". */
  readonly schedule: string;
}

export type ProjectRoutineLister = (projectId: string) => Promise<readonly ProjectRoutineLine[]>;

/**
 * A Project's Routines, which the Routines module registers a lister for as it starts, so the
 * Project's record names them without Projects calling Routines, which imports Projects.
 */
@Injectable()
export class ProjectRoutineLines {
  private readonly logger = new Logger(ProjectRoutineLines.name);
  private lister: ProjectRoutineLister | undefined;

  register(lister: ProjectRoutineLister): void {
    this.lister = lister;
  }

  /** None when no lister is registered or it throws (logged). */
  async of(projectId: string): Promise<readonly ProjectRoutineLine[]> {
    if (this.lister === undefined) return [];
    try {
      return await this.lister(projectId);
    } catch (error) {
      this.logger.error(
        `Listing the Routines of the Project ${projectId} failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return [];
    }
  }
}
