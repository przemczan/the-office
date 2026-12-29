import type { SharedCache } from "../domain/shared-cache.js";
import { SharedCacheRepository } from "./shared-cache-repository.js";

/** The Shared caches in memory. */
export class SharedCacheRepositoryForTests extends SharedCacheRepository {
  private readonly byProject = new Map<string, SharedCache>();

  find(projectId: string): Promise<SharedCache | undefined> {
    return Promise.resolve(this.byProject.get(projectId));
  }

  list(): Promise<readonly SharedCache[]> {
    return Promise.resolve([...this.byProject.values()]);
  }

  save(sharedCache: SharedCache): Promise<void> {
    this.byProject.set(sharedCache.projectId, sharedCache);
    return Promise.resolve();
  }

  remove(projectId: string): Promise<void> {
    this.byProject.delete(projectId);
    return Promise.resolve();
  }
}
