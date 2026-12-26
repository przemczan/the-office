import { Injectable, Optional } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import { RefusedFolders } from "../../engine/index.js";
import { ExperimentChanged } from "../domain/experiment-events.js";
import { ExperimentRefused } from "../domain/experiment-refused.js";
import { refuseUnlessDraft } from "../domain/experiment.js";
import {
  finalCheckProblems,
  writtenFinalCheck,
  type DataFolderSurroundings,
  type FinalCheck,
} from "../domain/final-check.js";
import { ExperimentProjects } from "../ports/experiment-projects.js";
import { FinalCheckRepository } from "../ports/final-check-repository.js";
import { WorkstationFolders } from "../ports/workstation-folders.js";
import { ExperimentLocks } from "./experiment-locks.js";
import { Experiments } from "./experiments.js";
import { FinalCheckFolders } from "./final-check-folders.js";

/** A final check with why it couldn't run now. */
export interface FinalCheckRead {
  readonly finalCheck: FinalCheck | undefined;
  readonly problems: readonly string[];
}

/**
 * The Experiments' final checks (spec §2.21, "The final check"), read and set by users alone: only
 * the users' own routes call it, never an Office tool.
 */
@Injectable()
export class FinalChecks {
  constructor(
    private readonly experiments: Experiments,
    private readonly repository: FinalCheckRepository,
    private readonly folders: FinalCheckFolders,
    private readonly projects: ExperimentProjects,
    private readonly workstation: WorkstationFolders,
    private readonly officeData: OfficeDataDirectory,
    private readonly locks: ExperimentLocks,
    private readonly events: EventBus,
    @Optional() private readonly refusedFolders?: RefusedFolders,
  ) {}

  /** Throws ExperimentNotFound. */
  async read(experimentId: string): Promise<FinalCheckRead> {
    await this.experiments.find(experimentId);
    const finalCheck = await this.repository.find(experimentId);
    return { finalCheck, problems: finalCheck ? await this.problemsOf(finalCheck) : [] };
  }

  /** Refused, with every reason, for one that couldn't run, and once the Experiment has started. */
  save(experimentId: string, given: FinalCheck): Promise<FinalCheckRead> {
    return this.locks.run(experimentId, async () => {
      const experiment = await this.experiments.find(experimentId);
      refuseUnlessDraft(experiment);
      const finalCheck = writtenFinalCheck(given);
      const problems = await this.problemsOf(finalCheck);
      if (problems.length > 0) throw new ExperimentRefused(problems);
      await this.folders.hiding(finalCheck.dataFolder, () =>
        this.repository.save(experimentId, finalCheck),
      );
      await this.events.publish(new ExperimentChanged(experiment.projectId, experimentId));
      return { finalCheck, problems: [] };
    });
  }

  remove(experimentId: string): Promise<void> {
    return this.locks.run(experimentId, async () => {
      const experiment = await this.experiments.find(experimentId);
      refuseUnlessDraft(experiment);
      await this.repository.remove(experimentId);
      await this.events.publish(new ExperimentChanged(experiment.projectId, experimentId));
    });
  }

  private async problemsOf(finalCheck: FinalCheck): Promise<string[]> {
    const { dataFolder } = finalCheck;
    return finalCheckProblems(
      finalCheck,
      dataFolder === null
        ? undefined
        : { named: dataFolder, resolved: await this.workstation.resolved(dataFolder) },
      await this.surroundings(),
    );
  }

  private async surroundings(): Promise<DataFolderSurroundings> {
    const resolved = async (folder: string) => (await this.workstation.resolved(folder)) ?? folder;
    const projects = await this.projects.folders();
    return {
      officeDataDirectory: await resolved(this.officeData.path),
      projectFolders: await Promise.all(
        projects.map(async ({ name, folder }) => ({ name, folder: await resolved(folder) })),
      ),
      // Each is given as named and as resolved.
      filesSpaceFolders: this.refusedFolders?.filesSpaceRoots() ?? [],
    };
  }
}
