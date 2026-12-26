import { Injectable, Logger, Optional, type OnModuleInit } from "@nestjs/common";
import { failureMessage } from "../../../platform/database/root-cause-message.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import { KeyedLocks } from "../../../platform/locks/keyed-locks.js";
import { RefusedFolders, type FolderSource } from "../../engine/index.js";
import { ExperimentChanged } from "../domain/experiment-events.js";
import { FinalCheckRepository } from "../ports/final-check-repository.js";
import { WorkstationFolders } from "../ports/workstation-folders.js";

/**
 * The final checks' data folders, and the one their runs keep their files in, which Engine's hook
 * refuses to every session (spec §2.21, "How it stays hidden"): kept in memory, as the hook reads
 * them on every check, each as named and resolved through its links. The Office doesn't start when they can't be read, rather than hide nothing.
 */
@Injectable()
export class FinalCheckFolders implements OnModuleInit, FolderSource {
  private readonly logger = new Logger(FinalCheckFolders.name);
  private kept: readonly string[] = [];
  /** The folders of saves under way, hidden before they are kept. */
  private readonly saving = new Set<readonly string[]>();
  /** One read at a time, so one begun before a save never replaces what a later one found. */
  private readonly reads = new KeyedLocks();

  constructor(
    private readonly repository: FinalCheckRepository,
    private readonly workstation: WorkstationFolders,
    private readonly events: EventBus,
    private readonly officeData: OfficeDataDirectory,
    // Engine's, which a test app's stand-in Engine may leave out: then no hook reads the folders.
    @Optional() private readonly refusedFolders?: RefusedFolders,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.read();
    this.refusedFolders?.registerSecretFolders(this);
    this.events.subscribe(ExperimentChanged, async () => {
      await this.refresh();
    });
  }

  folders(): readonly string[] {
    const ofRuns = this.officeData.folder("final-checks");
    return [...new Set([ofRuns, ...this.kept, ...[...this.saving].flat()])];
  }

  /** Runs `save`, with `folder` hidden from before it starts. */
  async hiding(folder: string | null, save: () => Promise<void>): Promise<void> {
    const names = folder === null ? [] : await this.namesOf(folder);
    this.saving.add(names);
    try {
      await save();
    } catch (error) {
      this.saving.delete(names);
      throw error;
    }
    if (await this.refresh()) this.saving.delete(names);
  }

  /** Reads them again; a failed read keeps those read before. */
  private async refresh(): Promise<boolean> {
    try {
      await this.read();
      return true;
    } catch (error) {
      this.logger.warn(`The final checks' data folders couldn't be read: ${failureMessage(error)}`);
      return false;
    }
  }

  private read(): Promise<void> {
    return this.reads.run("data folders", async () => {
      const named = await this.repository.dataFolders();
      this.kept = (await Promise.all(named.map((folder) => this.namesOf(folder)))).flat();
    });
  }

  private async namesOf(folder: string): Promise<string[]> {
    const resolved = await this.workstation.resolved(folder);
    return resolved === undefined || resolved === folder ? [folder] : [folder, resolved];
  }
}
