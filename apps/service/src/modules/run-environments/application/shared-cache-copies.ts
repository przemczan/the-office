import { Injectable, Logger } from "@nestjs/common";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { sharedCacheVolumeOf } from "../domain/shared-cache.js";
import {
  ContainerRuntime,
  ContainerRuntimeFailed,
  type ComposeProject,
  type StreamedOutputMask,
  type VolumeCopy,
} from "../ports/container-runtime.js";
import { SharedCacheRepository } from "../ports/shared-cache-repository.js";
import { RunEnvironmentFolders } from "./run-environment-folders.js";
import { note } from "./run-environment-images.js";

/** A compose project about to start, whose new volumes take the Project's Shared cache. */
export interface SharedCacheCopyTarget {
  readonly projectId: string;
  readonly project: ComposeProject;
  /** The volumes its definition labels for the Shared cache. */
  readonly sharedCacheVolumes: readonly string[];
  /** The Project's image, whose `cp` copies them. */
  readonly image: string;
  /** The compose project's folder in the Office data directory, which is there already. */
  readonly folder: string;
  readonly outputFile: string;
  readonly mask?: StreamedOutputMask;
  readonly signal?: AbortSignal;
}

/**
 * Names, in the compose project's folder, the volumes being copied into while they are: one found
 * at the next start says The Office stopped during the copy.
 */
const COPYING_FILE = "shared-cache-copying.json";

/**
 * Copies a Project's Shared cache into the labelled volumes of a run environment that starts (spec
 * §5.5, "The Shared cache"): the one step a Task's, an Experiment's and an Action run's share. Only
 * a volume made for this start is copied into, before its services start. A copy that fails is
 * logged and leaves its volumes to start empty.
 */
@Injectable()
export class SharedCacheCopies {
  private readonly logger = new Logger(SharedCacheCopies.name);
  /** Per Project, the copies reading its Shared cache now. */
  private readonly reading = new Map<string, Set<Promise<unknown>>>();

  constructor(
    private readonly runtime: ContainerRuntime,
    private readonly sharedCaches: SharedCacheRepository,
    private readonly folders: RunEnvironmentFolders,
  ) {}

  /**
   * Called before the compose project's `up`. Throws only when a volume left half filled couldn't
   * be removed, as nothing may start on one; the next start tries again.
   */
  async copyInto(target: SharedCacheCopyTarget): Promise<void> {
    await this.removeCutOff(target);
    if (target.sharedCacheVolumes.length === 0) return;
    const copying = this.copy(target);
    // Told of before anything is read, so a Shared cache replaced meanwhile stays until it ends.
    const settled = copying.catch(() => undefined);
    const reading = this.reading.get(target.projectId) ?? new Set();
    this.reading.set(target.projectId, reading.add(settled));
    try {
      await copying;
    } finally {
      reading.delete(settled);
      if (reading.size === 0) this.reading.delete(target.projectId);
    }
  }

  /**
   * Resolves once every copy that began before the call has ended: a Shared cache replaced or
   * cleared before it is read by none after it, so its volumes can go.
   */
  async ended(projectId: string): Promise<void> {
    await Promise.all(this.reading.get(projectId) ?? []);
  }

  private async copy(target: SharedCacheCopyTarget): Promise<void> {
    const { project, image, outputFile, mask, signal } = target;
    let copies: readonly VolumeCopy[] = [];
    try {
      copies = await this.copiesFor(target);
      if (copies.length === 0) return;
      await note(outputFile, "Copying the Project's Shared cache.");
      await writeFile(copyingFileOf(target), JSON.stringify(copies.map(({ to }) => to)));
      await this.runtime.create(project, outputFile, mask);
      for (const copy of copies) {
        // Compose makes none for a volume no service uses, and a copy would make it, never removed.
        if (!(await this.runtime.volumeExists(copy.to))) continue;
        await this.runtime.copyVolume({ ...copy, image }, signal);
      }
      await rm(copyingFileOf(target), { force: true });
    } catch (error) {
      if (signal?.aborted !== true) {
        this.logger.warn(
          `The Shared cache of the Project ${target.projectId} wasn't copied into ${project.name}, which starts with it empty.`,
          error,
        );
        await note(outputFile, "The Shared cache couldn't be copied; its volumes start empty.");
      }
      if (copies.length > 0) {
        await this.removeHalfFilled(
          target,
          copies.map(({ to }) => to),
        );
      }
    }
  }

  /** From each volume the Shared cache holds into the labelled one of its name not made yet. */
  private async copiesFor({
    projectId,
    project,
    sharedCacheVolumes,
    image,
  }: SharedCacheCopyTarget): Promise<readonly VolumeCopy[]> {
    const contents = (await this.sharedCaches.find(projectId))?.contents;
    if (contents === undefined) return [];
    const copies: VolumeCopy[] = [];
    for (const volume of sharedCacheVolumes) {
      if (!contents.volumes.includes(volume)) continue;
      // Compose's own name for it: a definition can't set another.
      const to = `${project.name}_${volume}`;
      if (await this.runtime.volumeExists(to)) continue;
      const from = sharedCacheVolumeOf(
        this.folders.instance,
        projectId,
        contents.generation,
        volume,
      );
      // The runtime would make a missing one, empty, as it mounts it.
      if (!(await this.runtime.volumeExists(from))) {
        throw new ContainerRuntimeFailed(`The Shared cache's volume ${from} isn't there.`);
      }
      copies.push({ from, to, image });
    }
    return copies;
  }

  /** Removes what a copy cut off by The Office's stop left. */
  private async removeCutOff(target: SharedCacheCopyTarget): Promise<void> {
    const text = await readFile(copyingFileOf(target), "utf8").catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return undefined;
        throw error;
      },
    );
    if (text === undefined) return;
    this.logger.warn(
      `Copying the Shared cache into ${target.project.name} was cut off; it is copied again.`,
    );
    await this.removeHalfFilled(target, volumesIn(text, target));
  }

  /** The containers go first, as they hold the volumes; the project's other volumes stay. */
  private async removeHalfFilled(
    target: SharedCacheCopyTarget,
    volumes: readonly string[],
  ): Promise<void> {
    await this.runtime.down(target.project.name, { keepVolumes: true });
    await this.runtime.removeVolumes(volumes);
    await rm(copyingFileOf(target), { force: true });
  }
}

function copyingFileOf({ folder }: SharedCacheCopyTarget): string {
  return join(folder, COPYING_FILE);
}

/**
 * The volumes the file names; every labelled one when the stop cut its writing off, as no copy had
 * begun then and what they hold can be downloaded again.
 */
function volumesIn(
  text: string,
  { project, sharedCacheVolumes }: SharedCacheCopyTarget,
): readonly string[] {
  try {
    return JSON.parse(text) as readonly string[];
  } catch {
    return sharedCacheVolumes.map((volume) => `${project.name}_${volume}`);
  }
}
