import type { ExperimentProject } from "../domain/experiment-problems.js";

export abstract class ExperimentProjects {
  abstract find(projectId: string): Promise<ExperimentProject | undefined>;
  /** Every Project's own repository folder, as named. */
  abstract folders(): Promise<readonly { readonly name: string; readonly folder: string }[]>;
  /** Every file of the base branch's last commit known here; none while it has no commit. */
  abstract baseBranchFiles(projectId: string): Promise<readonly string[]>;
  /** Every file of the Project at `commit`. */
  abstract filesAt(projectId: string, commit: string): Promise<readonly string[]>;
}
