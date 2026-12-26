import { Injectable, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { ShelfToolRecordChanged } from "../domain/shelf-tool-events.js";
import { anHourBefore, oldestRefusalKept } from "../domain/tool-create.js";
import type { ToolFileChange } from "../domain/tool-folder.js";
import { ToolFileChangesRepository } from "../ports/tool-file-changes-repository.js";

export const FILE_CHANGES_SWEEP = "delete old file changes from the tools' records";

/** What open tools changed in their folders, for their records; a background run keeps its own. */
@Injectable()
export class FileChanges implements OnModuleInit {
  constructor(
    private readonly repository: ToolFileChangesRepository,
    private readonly events: EventBus,
    private readonly schedule: Schedule,
  ) {}

  onModuleInit(): void {
    this.schedule.daily(FILE_CHANGES_SWEEP, () =>
      this.repository.deleteBefore(oldestRefusalKept(this.schedule.now())),
    );
  }

  async record(changed: Omit<ToolFileChange, "at">): Promise<void> {
    const at = this.schedule.now();
    const isNew = await this.repository.count({ ...changed, at }, anHourBefore(at));
    if (isNew) await this.events.publish(new ShelfToolRecordChanged(changed.toolId));
  }
}
