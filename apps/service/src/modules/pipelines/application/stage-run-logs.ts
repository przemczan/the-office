import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { Injectable } from "@nestjs/common";
import { readLogFrom, type LogSlice } from "../../../platform/files/read-log-from.js";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";

/**
 * Each running Script Stage's log, `<office-data>/stage-run-logs/<task id>/<stage run id>.log`
 * (spec §2.3.1): what its install, command and re-run print, masked, as they print it, so the run
 * details follow it live. It is removed as the run ends; the saved command outputs are the record.
 */
@Injectable()
export class StageRunLogs {
  constructor(private readonly officeData: OfficeDataDirectory) {}

  fileOf(taskId: string, runId: string): string {
    return this.officeData.stageRunLog(taskId, runId);
  }

  /** Makes the run's log, empty, replacing one an earlier start of the run left. */
  async start(taskId: string, runId: string): Promise<string> {
    const file = this.fileOf(taskId, runId);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, "");
    return file;
  }

  /** The run's log from byte `from` on; nothing when it has none. */
  read(taskId: string, runId: string, from: number): Promise<LogSlice> {
    return readLogFrom(this.fileOf(taskId, runId), from);
  }

  async remove(taskId: string, runId: string): Promise<void> {
    await rm(this.fileOf(taskId, runId), { force: true });
  }

  /** As The Office starts: removes every log a run left when The Office stopped. */
  async sweep(): Promise<void> {
    await rm(this.officeData.folder("stage-run-logs"), { recursive: true, force: true });
  }
}
