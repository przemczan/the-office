import { Injectable, Logger } from "@nestjs/common";
import { KeyedLocks } from "../../../platform/locks/keyed-locks.js";
import {
  RunEnvironmentProjectNotFound,
  RunEnvironmentSettingRefused,
} from "../domain/run-environment-setting-refused.js";
import {
  buildCacheLabels,
  buildCacheVolumeOf,
  buildCacheVolumePrefix,
  officeLabels,
} from "../domain/run-environment.js";
import { ContainerRuntime, ContainerRuntimeFailed } from "../ports/container-runtime.js";
import { KnownProjects } from "../ports/known-projects.js";
import { RunEnvironmentFolders } from "./run-environment-folders.js";
import { RunEnvironmentImages } from "./run-environment-images.js";

/** A Project's build cache volume, as the Project page shows it. */
export interface ProjectBuildCache {
  /** Whether there is one: a Build to install build makes it. */
  readonly exists: boolean;
  /** Undefined with no volume, or no image of the Project's to read its size with. */
  readonly sizeBytes: number | undefined;
}

/**
 * The Projects' build cache volumes (spec §5.5, "The build cache volume"): made for a Build to
 * install build and kept for the next one, until the user clears it or its Project is gone. It
 * holds the Android debug signing key, so nothing else removes it.
 */
@Injectable()
export class BuildCaches {
  private readonly logger = new Logger(BuildCaches.name);
  /** Per Project: a build takes its volume, or it is read or cleared, one at a time. */
  private readonly locks = new KeyedLocks();
  /** The Project whose volume each running build uses, by the Test instance's id. */
  private readonly users = new Map<string, string>();

  constructor(
    private readonly runtime: ContainerRuntime,
    private readonly images: RunEnvironmentImages,
    private readonly folders: RunEnvironmentFolders,
    private readonly projects: KnownProjects,
  ) {}

  /** Makes the Project's volume when there is none, and keeps it from Clear until `giveBack`. */
  async take(instanceId: string, projectId: string): Promise<void> {
    await this.locks.run(projectId, async () => {
      await this.runtime.createVolume(
        this.volumeOf(projectId),
        buildCacheLabels(this.folders.instance, projectId),
      );
      this.users.set(instanceId, projectId);
    });
  }

  /** Once the build's compose project is gone; nothing for an instance that took none. */
  giveBack(instanceId: string): void {
    this.users.delete(instanceId);
  }

  /** Refused (RunEnvironmentSettingRefused) when the container runtime can't be asked. */
  async read(projectId: string): Promise<ProjectBuildCache> {
    await this.requireProject(projectId);
    return this.locks.run(projectId, () =>
      refusingInItsWords(async () => {
        const volume = this.volumeOf(projectId);
        const exists = await this.runtime.volumeExists(volume);
        const image = exists ? await this.images.newestOf(projectId) : undefined;
        const sizeBytes =
          image === undefined ? undefined : await this.runtime.volumeSizeBytes(volume, image);
        return { exists, sizeBytes };
      }),
    );
  }

  /** Removes the volume, signing key and all; refused while a build uses it. */
  async clear(projectId: string): Promise<ProjectBuildCache> {
    await this.requireProject(projectId);
    await this.locks.run(projectId, async () => {
      if ([...this.users.values()].includes(projectId)) {
        throw new RunEnvironmentSettingRefused([
          "A Build to install build uses the build cache volume now. Clear it once the build has ended.",
        ]);
      }
      await refusingInItsWords(() => this.runtime.removeVolumes([this.volumeOf(projectId)]));
    });
    return { exists: false, sizeBytes: undefined };
  }

  /**
   * As The Office starts, once the builds its stop cut off were removed: removes the volume of
   * every Project that is gone. One that can't be removed is logged and the others go on.
   */
  async sweep(): Promise<void> {
    const { instance } = this.folders;
    // By name, never by label, as a Task's definition can write any label. Listed before the
    // Projects, so one added meanwhile has its volume on neither list or its Project on this one.
    const volumes = (await this.runtime.listByLabel(officeLabels(instance)))
      .filter(
        ({ kind, id }) => kind === "volume" && id.startsWith(buildCacheVolumePrefix(instance)),
      )
      .map(({ id }) => id);
    const kept = new Set((await this.projects.ids()).map((id) => this.volumeOf(id)));
    for (const volume of volumes.filter((name) => !kept.has(name))) {
      try {
        await this.runtime.removeVolumes([volume]);
        this.logger.log(`Removed ${volume}, whose Project is gone.`);
      } catch (error) {
        this.logger.warn(`The build cache volume ${volume} wasn't removed.`, error);
      }
    }
  }

  private volumeOf(projectId: string): string {
    return buildCacheVolumeOf(this.folders.instance, projectId);
  }

  private async requireProject(projectId: string): Promise<void> {
    if (!(await this.projects.ids()).includes(projectId)) {
      throw new RunEnvironmentProjectNotFound(projectId);
    }
  }
}

async function refusingInItsWords<Result>(work: () => Promise<Result>): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ContainerRuntimeFailed) {
      throw new RunEnvironmentSettingRefused([error.message]);
    }
    throw error;
  }
}
