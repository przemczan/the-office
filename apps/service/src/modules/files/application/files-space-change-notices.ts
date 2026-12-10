import { Injectable, Logger } from "@nestjs/common";
import type { MadeBy } from "../domain/files-space-events.js";
import type { HistoryChange } from "../domain/files-space-records.js";

/** A change recorded in a Files space's History, as the modules that listen read it. */
export interface FilesSpaceChangeNotice {
  readonly filesSpaceId: string;
  readonly change: HistoryChange;
  readonly entryId: string | null;
  readonly path: string | null;
  readonly toPath: string | null;
  readonly madeBy: MadeBy;
  readonly at: Date;
}

/** A module that hears of each change, such as Work for the work's History. */
export interface FilesSpaceChangeListener {
  changed(notice: FilesSpaceChangeNotice): Promise<void>;
}

/**
 * The registry of the modules that hear of Files space changes (spec §2.17, "Changes on the work's
 * History"): Files never imports them, so the composition root adds each listener as The Office
 * starts. A listener's failure is logged, never the write's.
 */
@Injectable()
export class FilesSpaceChangeNotices {
  private readonly logger = new Logger(FilesSpaceChangeNotices.name);
  private readonly listeners: FilesSpaceChangeListener[] = [];

  add(listener: FilesSpaceChangeListener): void {
    this.listeners.push(listener);
  }

  async notify(notice: FilesSpaceChangeNotice): Promise<void> {
    for (const listener of this.listeners) {
      try {
        await listener.changed(notice);
      } catch (error) {
        this.logger.error(`A Files space change wasn't heard: ${String(error)}`);
      }
    }
  }
}
