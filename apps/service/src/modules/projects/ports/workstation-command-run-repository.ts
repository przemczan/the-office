import type { WorkstationCommandRunRecord } from "../domain/workstation-command-run.js";

/** Where the Workstation commands that ran are kept. */
export abstract class WorkstationCommandRunRepository {
  abstract save(run: WorkstationCommandRunRecord): Promise<void>;

  /** The Project's newest runs, newest first, at most `limit`. */
  abstract newest(
    projectId: string,
    limit: number,
  ): Promise<readonly WorkstationCommandRunRecord[]>;
}
