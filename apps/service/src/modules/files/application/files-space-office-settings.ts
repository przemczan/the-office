import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { FilesSpaceSettingsChanged, type MadeBy } from "../domain/files-space-events.js";
import { FilesSpaceRefused } from "../domain/files-space-refused.js";
import {
  filesSpaceSettingsProblems,
  type FilesSpaceSettings,
} from "../domain/files-space-settings.js";
import { FilesSpaceSettingsStore } from "../ports/files-space-settings-store.js";

/** The Files space's Office settings: the Upload size limit and the Bin period (spec §2.17 Defaults). */
@Injectable()
export class FilesSpaceOfficeSettings {
  constructor(
    private readonly store: FilesSpaceSettingsStore,
    private readonly events: EventBus,
  ) {}

  read(): Promise<FilesSpaceSettings> {
    return this.store.read();
  }

  /** Saves the settings and answers them as saved; refused (`FilesSpaceRefused`) with every problem. */
  async set(settings: FilesSpaceSettings, madeBy: MadeBy): Promise<FilesSpaceSettings> {
    const problems = filesSpaceSettingsProblems(settings);
    if (problems.length > 0) throw new FilesSpaceRefused(problems);
    await this.store.save({
      uploadSizeLimit: settings.uploadSizeLimit,
      binPeriodDays: settings.binPeriodDays,
    });
    await this.events.publish(new FilesSpaceSettingsChanged(madeBy));
    return this.store.read();
  }
}
