import { Injectable } from "@nestjs/common";
import { appendFile, mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { readLogFrom, type LogSlice } from "../../../platform/files/read-log-from.js";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";

/** Hides Secret variables' values in a line the module writes itself. */
export interface LineMask {
  mask(text: string): string;
}

const NO_LINE_MASK: LineMask = { mask: (text) => text };

/**
 * Each instance's files in `<office-data>/test-instances/`: its checkout, `<id>/`, removed when it
 * ends (spec §5.5, "A test instance's checkout"), and its log, `<id>.log` beside it, kept with the
 * instance (spec §2.12, "Log"); and a Built instance's files in `<office-data>/test-builds/<id>/`.
 */
@Injectable()
export class InstanceFiles {
  constructor(private readonly officeData: OfficeDataDirectory) {}

  get folder(): string {
    return this.officeData.folder("test-instances");
  }

  checkoutOf(id: string): string {
    return this.officeData.testInstanceFolder(id);
  }

  logOf(id: string): string {
    return join(this.folder, `${id}.log`);
  }

  /** Where a Built instance's files are kept: `<office-data>/test-builds/<id>/`. */
  buildFilesOf(id: string): string {
    return join(this.officeData.folder("test-builds"), id);
  }

  /** Removes a Built instance's files; none there is no failure. */
  async removeBuildFiles(id: string): Promise<void> {
    await rm(this.buildFilesOf(id), { recursive: true, force: true, maxRetries: 5 });
  }

  /** Appends one line of The Office's own to the instance's log, masked. */
  async note(id: string, line: string, mask: LineMask = NO_LINE_MASK): Promise<void> {
    await mkdir(this.folder, { recursive: true });
    await appendFile(this.logOf(id), `[The Office] ${mask.mask(line)}\n`);
  }

  /**
   * The log from byte `from` on, at most so much at once and never cutting a character in two, and
   * the offset to read on from; nothing yet when there is no log.
   */
  read(id: string, from: number): Promise<LogSlice> {
    return readLogFrom(this.logOf(id), from);
  }

  /** The checkouts left in the folder, by their folders; the logs stay. */
  async leftCheckouts(): Promise<string[]> {
    const entries = await readdir(this.folder, { withFileTypes: true }).catch(() => []);
    return entries
      .filter((entry) => entry.isDirectory())
      .map(({ name }) => join(this.folder, name));
  }
}
