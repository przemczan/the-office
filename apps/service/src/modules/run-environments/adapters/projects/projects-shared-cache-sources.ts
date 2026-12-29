import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../../platform/events/event-bus.js";
import {
  CommittedFiles,
  ProjectSharedCacheChanged,
  SharedCacheFillSources,
  type SharedCacheFillSource,
} from "../../../projects/index.js";
import { SharedCacheSources } from "../../ports/shared-cache-sources.js";

/** The Projects' settings, commands and checkouts of a fill, through `SharedCacheFillSources`. */
@Injectable()
export class ProjectsSharedCacheSources extends SharedCacheSources {
  constructor(
    private readonly sources: SharedCacheFillSources,
    private readonly committedFiles: CommittedFiles,
    private readonly events: EventBus,
  ) {
    super();
  }

  all(): Promise<readonly SharedCacheFillSource[]> {
    return this.sources.all();
  }

  find(projectId: string): Promise<SharedCacheFillSource | undefined> {
    return this.sources.find(projectId);
  }

  async baseDigest(projectId: string): Promise<string | undefined> {
    const commit = await this.committedFiles.lastFetchedBase(projectId);
    return commit === undefined ? undefined : this.sources.digestAt(projectId, commit);
  }

  freshBase(projectId: string): Promise<string> {
    return this.sources.freshBase(projectId);
  }

  checkOut(projectId: string, fillId: string, commit: string): Promise<string> {
    return this.sources.checkOut(projectId, fillId, commit);
  }

  logFileOf(fillId: string): string {
    return this.sources.logFileOf(fillId);
  }

  remove(fillId: string): Promise<void> {
    return this.sources.remove(fillId);
  }

  sweep(): Promise<void> {
    return this.sources.sweep();
  }

  onSettingChanged(listener: () => void): void {
    this.events.subscribe(ProjectSharedCacheChanged, listener);
  }
}
