import type { SharedCache } from "../domain/shared-cache.js";

/** The Projects' Shared caches, one per Project at most. */
export abstract class SharedCacheRepository {
  /** Undefined for a Project whose Shared cache was never filled nor asked for. */
  abstract find(projectId: string): Promise<SharedCache | undefined>;

  abstract list(): Promise<readonly SharedCache[]>;

  /** Saves it whole, over the one the Project has. */
  abstract save(sharedCache: SharedCache): Promise<void>;

  abstract remove(projectId: string): Promise<void>;
}
