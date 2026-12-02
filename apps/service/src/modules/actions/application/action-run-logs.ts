import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { Injectable } from "@nestjs/common";
import { readLogFrom, type LogSlice } from "../../../platform/files/read-log-from.js";
import { ActionProjects } from "../ports/action-projects.js";

/** Hides Secret variables' values in a line The Office writes itself. */
export interface LineMask {
  mask(text: string): string;
}

const NO_LINE_MASK: LineMask = { mask: (text) => text };

/**
 * Each Project command run's and Workflow run's log, `<office-data>/action-runs/<run id>.log`
 * (spec §2.15, "Log"): The Office's own lines, `[The Office] …`, masked, and what the commands
 * print, which their runner appends masked. Kept with the run; removed with it.
 */
@Injectable()
export class ActionRunLogs {
  constructor(private readonly projects: ActionProjects) {}

  /** Appends one line of The Office's own, masked. */
  async note(runId: string, line: string, mask: LineMask = NO_LINE_MASK): Promise<void> {
    const file = this.projects.logFileOf(runId);
    await mkdir(dirname(file), { recursive: true });
    await appendFile(file, `[The Office] ${mask.mask(line)}\n`);
  }

  /**
   * The log from byte `from` on, at most so much at once and never cutting a character in two, and
   * the offset to read on from; nothing yet when there is no log.
   */
  read(runId: string, from: number): Promise<LogSlice> {
    return readLogFrom(this.projects.logFileOf(runId), from);
  }

  remove(runId: string): Promise<void> {
    return this.projects.removeLog(runId);
  }
}
