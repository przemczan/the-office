import { randomUUID } from "node:crypto";
import { open } from "node:fs/promises";
import { Injectable, Logger } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { KeyedLocks } from "../../../platform/locks/keyed-locks.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import type { SharedCacheFillSource } from "../../projects/index.js";
import { SharedCacheChanged } from "../domain/run-environment-events.js";
import {
  RunEnvironmentProjectNotFound,
  RunEnvironmentSettingRefused,
} from "../domain/run-environment-setting-refused.js";
import { officeLabels } from "../domain/run-environment.js";
import {
  sharedCacheLabels,
  sharedCacheVolumeOf,
  sharedCacheVolumePrefix,
  type SharedCache,
  type SharedCacheContents,
} from "../domain/shared-cache.js";
import { ContainerRuntime } from "../ports/container-runtime.js";
import { FireAlarmSignals } from "../ports/fire-alarm-signals.js";
import { SharedCacheRepository } from "../ports/shared-cache-repository.js";
import { SharedCacheSources } from "../ports/shared-cache-sources.js";
import {
  ActionRunEnvironments,
  type ActionRunEnd,
  type FilledSharedCache,
} from "./action-run-environments.js";
import { RunEnvironmentFolders } from "./run-environment-folders.js";
import { RunEnvironmentSlots } from "./run-environment-slots.js";
import { SharedCacheCopies } from "./shared-cache-copies.js";

/** How often the base branches' files are compared with what each Shared cache was filled from. */
export const DUE_CHECK_INTERVAL_MS = 10 * 60_000;
export const DUE_CHECK_JOB = "Shared caches due for a fill";

/** How long a fill's commands may take together. */
const FILL_TIMEOUT_MS = 60 * 60_000;

/** How much of a failed fill's log is kept, and read for it. */
const FAILURE_OUTPUT_LINES = 40;
const FAILURE_OUTPUT_BYTES = 64 * 1024;

/** Where a Project's fill is. */
export type SharedCacheFillState =
  | { readonly state: "none" }
  | { readonly state: "waiting" }
  | { readonly state: "running"; readonly startedAt: Date };

/** A Project's Shared cache with its setting and its fill, as the Project page shows it. */
export interface ProjectSharedCacheState {
  readonly projectName: string;
  readonly setting: SharedCacheFillSource["setting"];
  readonly contents: SharedCacheContents | undefined;
  readonly fill: SharedCacheFillState;
  readonly lastFailure: SharedCache["lastFailure"];
}

interface RunningFill {
  readonly id: string;
  readonly projectId: string;
  readonly startedAt: Date;
  /** Aborted as it gives way, the fire alarm sounds or it is no longer wanted. */
  readonly stopping: AbortController;
}

/**
 * Fills the Projects' Shared caches (spec §5.5, "The Shared cache"), the only writer they have: one
 * fill at a time in the Office, of the base branch, in an environment of its own that starts from
 * empty volumes. A fill is due when the files that start one changed on the base branch since the
 * last one ended, or the user asked. It borrows a run environment slot nobody needs and gives it
 * back at once to whoever comes for one. One stopped so, by the fire alarm or by a restart stays
 * due; one that failed isn't tried again until the files change or the user asks.
 */
@Injectable()
export class SharedCacheFills {
  private readonly logger = new Logger(SharedCacheFills.name);
  /** Held while a Project's row is read and saved, or a fill is chosen. */
  private readonly locks = new KeyedLocks();
  /** The Projects whose files changed, with what they are now. */
  private readonly due = new Map<string, string>();
  private running: RunningFill | undefined;
  private begun = false;

  constructor(
    private readonly sources: SharedCacheSources,
    private readonly sharedCaches: SharedCacheRepository,
    private readonly environments: ActionRunEnvironments,
    private readonly copies: SharedCacheCopies,
    private readonly runtime: ContainerRuntime,
    private readonly folders: RunEnvironmentFolders,
    private readonly slots: RunEnvironmentSlots,
    private readonly alarm: FireAlarmSignals,
    private readonly schedule: Schedule,
    private readonly events: EventBus,
  ) {}

  /**
   * As The Office starts, once the Action runs' environments were swept, a cut-off fill's among
   * them: removes what the last run left, then fills what is due from now on.
   */
  async begin(): Promise<void> {
    await this.sweep().catch((error: unknown) => {
      this.logger.warn("The Shared caches the last run left weren't swept.", error);
    });
    this.begun = true;
    this.slots.onChange(() => this.startNextSoon());
    this.alarm.onSoundedAsap(() => this.running?.stopping.abort());
    this.alarm.onAllClear(() => this.startNextSoon());
    this.sources.onSettingChanged(() => this.checkDueSoon());
    this.schedule.every(DUE_CHECK_JOB, DUE_CHECK_INTERVAL_MS, () => this.checkDue());
  }

  async read(projectId: string): Promise<ProjectSharedCacheState> {
    const source = await this.sourceOf(projectId);
    const sharedCache = await this.sharedCaches.find(projectId);
    return {
      projectName: source.projectName,
      setting: source.setting,
      contents: sharedCache?.contents,
      fill: this.fillOf(source, sharedCache),
      lastFailure: sharedCache?.lastFailure,
    };
  }

  /**
   * Asks for a fill, which starts once a slot is free; one going on is the fill asked for. Refused
   * (RunEnvironmentSettingRefused) while the Project can't be filled.
   */
  async fillNow(projectId: string): Promise<ProjectSharedCacheState> {
    const problems = problemsOf(await this.sourceOf(projectId));
    if (problems.length > 0) throw new RunEnvironmentSettingRefused(problems);
    if (this.running?.projectId !== projectId) {
      await this.change(projectId, (sharedCache) => ({ ...sharedCache, fillAsked: true }));
      await this.startNext();
    }
    return this.read(projectId);
  }

  /** Removes what it holds; the files it was filled from still don't start another fill. */
  async clear(projectId: string): Promise<ProjectSharedCacheState> {
    await this.sourceOf(projectId);
    const before = await this.change(projectId, (sharedCache) => ({
      ...sharedCache,
      contents: undefined,
    }));
    this.inBackground(this.removeVolumesOf(projectId, before.contents));
    return this.read(projectId);
  }

  private fillOf(
    source: SharedCacheFillSource,
    sharedCache: SharedCache | undefined,
  ): SharedCacheFillState {
    if (this.running?.projectId === source.projectId) {
      return { state: "running", startedAt: this.running.startedAt };
    }
    const wanted = sharedCache?.fillAsked === true || this.due.has(source.projectId);
    return { state: wanted && problemsOf(source).length === 0 ? "waiting" : "none" };
  }

  /** Compares every Project's files with those of its last fill, then starts one that is due. */
  private async checkDue(): Promise<void> {
    const sources = await this.sources.all();
    const fillable = sources.filter((source) => problemsOf(source).length === 0);
    const fillableIds = new Set(fillable.map(({ projectId }) => projectId));
    if (this.running && !fillableIds.has(this.running.projectId)) this.running.stopping.abort();
    for (const projectId of this.due.keys()) {
      if (!fillableIds.has(projectId)) this.due.delete(projectId);
    }
    for (const { projectId } of fillable) {
      try {
        await this.checkDueOf(projectId);
      } catch (error) {
        this.logger.warn(`Whether ${projectId}'s Shared cache is due wasn't read.`, error);
      }
    }
    await this.startNext();
  }

  private async checkDueOf(projectId: string): Promise<void> {
    const digest = await this.sources.baseDigest(projectId);
    const attempted = (await this.sharedCaches.find(projectId))?.attemptedDigest;
    const wasDue = this.due.has(projectId);
    if (digest === undefined || digest === attempted) this.due.delete(projectId);
    else this.due.set(projectId, digest);
    if (wasDue !== this.due.has(projectId)) await this.changed(projectId);
  }

  private startNextSoon(): void {
    this.inBackground(this.startNext());
  }

  private checkDueSoon(): void {
    this.inBackground(this.checkDue());
  }

  /** Starts a fill that is due, one the user asked for first, when none runs and a slot is free. */
  private async startNext(): Promise<void> {
    const chosen = await this.locks.run("the next fill", () => this.chooseNext());
    // Outside the lock, which would else be held for the whole fill.
    if (chosen) this.inBackground(this.run(chosen.fill, chosen.source));
  }

  private async chooseNext(): Promise<
    { readonly fill: RunningFill; readonly source: SharedCacheFillSource } | undefined
  > {
    if (!this.begun || this.running) return undefined;
    const source = await this.nextSource();
    if (source === undefined) return undefined;
    const fill: RunningFill = {
      id: randomUUID(),
      projectId: source.projectId,
      startedAt: this.schedule.now(),
      stopping: new AbortController(),
    };
    if (!(await this.slots.borrow(fill.id, () => fill.stopping.abort()))) return undefined;
    this.running = fill;
    // Read last: an alarm sounded from here on stops the running fill.
    if (await this.alarm.isOn()) {
      this.running = undefined;
      this.slots.giveBack(fill.id);
      return undefined;
    }
    return { fill, source };
  }

  private async nextSource(): Promise<SharedCacheFillSource | undefined> {
    const asked = (await this.sharedCaches.list()).filter(({ fillAsked }) => fillAsked);
    for (const projectId of new Set([...asked.map((each) => each.projectId), ...this.due.keys()])) {
      const source = await this.sources.find(projectId);
      if (source && problemsOf(source).length === 0) return source;
    }
    return undefined;
  }

  private async run(fill: RunningFill, source: SharedCacheFillSource): Promise<void> {
    const { id, projectId, stopping } = fill;
    try {
      await this.changed(projectId);
      await this.fill(fill, source);
    } finally {
      await this.sources.remove(id).catch((error: unknown) => {
        this.logger.warn(`The files of the fill ${id} weren't removed.`, error);
      });
      this.slots.giveBack(id);
      this.running = undefined;
      if (stopping.signal.aborted) {
        this.logger.log(`The fill of ${projectId}'s Shared cache was stopped.`);
      }
      await this.changed(projectId);
      this.startNextSoon();
    }
  }

  private async fill(
    { id, projectId, stopping: { signal } }: RunningFill,
    source: SharedCacheFillSource,
  ): Promise<void> {
    // Of the files as last fetched, as the due check reads them, so it finds these ones tried.
    let digest = this.due.get(projectId);
    const failed = (because: string): Promise<void> =>
      this.fail(projectId, digest, source.mask.mask(because), id);
    try {
      const commit = await this.sources.freshBase(projectId);
      digest = await this.sources.baseDigest(projectId);
      if (signal.aborted) return;
      const checkout = await this.sources.checkOut(projectId, id, commit);
      const end = await this.environments.run({
        runId: id,
        projectId,
        checkout,
        commands: source.commands,
        environment: {
          set: source.environment.set.map(({ name, value }) => ({ name, value })),
          unset: source.environment.unset,
          prependPath: source.environment.prependPath,
        },
        installCommand: source.install.installCommand,
        installInputs: source.install.installInputs,
        installVariables: source.install.installVariables,
        logFile: this.sources.logFileOf(id),
        mask: source.mask,
        timeoutMs: FILL_TIMEOUT_MS,
        signal,
        onSharedCacheFilled: (filled) => this.replace(projectId, commit, digest, filled, signal),
      });
      const because = failureOf(end);
      if (because !== undefined && !signal.aborted) await failed(because);
    } catch (error) {
      if (signal.aborted) return;
      this.logger.warn(`The fill of ${projectId}'s Shared cache failed.`, error);
      await failed(error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Copies what the commands left into volumes of its own, then makes them the Shared cache in
   * place of the old one, which goes once no copy reads it. Stopped or failed before that, it
   * leaves the old one as it was.
   */
  private async replace(
    projectId: string,
    commit: string,
    digest: string | undefined,
    { volumes, image }: FilledSharedCache,
    signal: AbortSignal,
  ): Promise<void> {
    const { instance } = this.folders;
    const generation = randomUUID().slice(0, 8);
    const made: string[] = [];
    let previous: SharedCache;
    try {
      const names: string[] = [];
      let sizeBytes = 0;
      for (const { name, runtimeName } of volumes) {
        // Compose makes none for a volume no service uses, and a copy would make it, empty.
        if (!(await this.runtime.volumeExists(runtimeName))) continue;
        const to = sharedCacheVolumeOf(instance, projectId, generation, name);
        made.push(to);
        names.push(name);
        await this.runtime.createVolume(to, sharedCacheLabels(instance, projectId));
        await this.runtime.copyVolume({ from: runtimeName, to, image }, signal);
        sizeBytes += await this.runtime.volumeSizeBytes(to, image);
      }
      signal.throwIfAborted();
      const contents = {
        filledAt: this.schedule.now(),
        commit,
        sizeBytes,
        generation,
        volumes: names,
      };
      previous = await this.change(projectId, (sharedCache) => ({
        ...sharedCache,
        contents,
        attemptedDigest: digest ?? sharedCache.attemptedDigest,
        fillAsked: false,
        lastFailure: undefined,
      }));
    } catch (error) {
      await this.runtime.removeVolumes(made).catch((removal: unknown) => {
        this.logger.warn(`The unfinished volumes of ${projectId}'s fill weren't removed.`, removal);
      });
      throw error;
    }
    this.settled(projectId, digest);
    await this.removeVolumesOf(projectId, previous.contents);
  }

  private async fail(
    projectId: string,
    digest: string | undefined,
    because: string,
    fillId: string,
  ): Promise<void> {
    this.logger.warn(`${projectId}'s Shared cache wasn't filled: ${because}`);
    const output = await endOf(this.sources.logFileOf(fillId));
    await this.change(projectId, (sharedCache) => ({
      ...sharedCache,
      attemptedDigest: digest ?? sharedCache.attemptedDigest,
      fillAsked: false,
      lastFailure: { failedAt: this.schedule.now(), because, output },
    }));
    this.settled(projectId, digest);
  }

  /** Files that changed again meanwhile stay due. */
  private settled(projectId: string, digest: string | undefined): void {
    if (digest === undefined || this.due.get(projectId) === digest) this.due.delete(projectId);
  }

  /** Saves the Project's Shared cache changed; answers it as it was. */
  private async change(
    projectId: string,
    changing: (sharedCache: SharedCache) => SharedCache,
  ): Promise<SharedCache> {
    const before = await this.locks.run(`the Project ${projectId}`, async () => {
      const found = (await this.sharedCaches.find(projectId)) ?? neverFilled(projectId);
      await this.sharedCaches.save(changing(found));
      return found;
    });
    await this.changed(projectId);
    return before;
  }

  /** Once no copy reads them; never rejects, as the next start's sweep finds those left. */
  private async removeVolumesOf(
    projectId: string,
    contents: SharedCacheContents | undefined,
  ): Promise<void> {
    if (contents === undefined) return;
    try {
      await this.copies.ended(projectId);
      await this.runtime.removeVolumes(this.volumesOf(projectId, contents));
    } catch (error) {
      this.logger.warn(`The replaced volumes of ${projectId}'s Shared cache stay.`, error);
    }
  }

  private volumesOf(projectId: string, { generation, volumes }: SharedCacheContents): string[] {
    return volumes.map((volume) =>
      sharedCacheVolumeOf(this.folders.instance, projectId, generation, volume),
    );
  }

  /** The files of cut-off fills, the rows of Projects gone, and every volume no row names. */
  private async sweep(): Promise<void> {
    await this.sources.sweep();
    const projectIds = new Set((await this.sources.all()).map(({ projectId }) => projectId));
    const kept = new Set<string>();
    for (const sharedCache of await this.sharedCaches.list()) {
      const { projectId, contents } = sharedCache;
      if (!projectIds.has(projectId)) await this.sharedCaches.remove(projectId);
      else if (contents) this.volumesOf(projectId, contents).forEach((name) => kept.add(name));
    }
    const { instance } = this.folders;
    const left = (await this.runtime.listByLabel(officeLabels(instance)))
      .filter(
        ({ kind, id }) => kind === "volume" && id.startsWith(sharedCacheVolumePrefix(instance)),
      )
      .map(({ id }) => id)
      .filter((name) => !kept.has(name));
    await this.runtime.removeVolumes(left);
  }

  private async sourceOf(projectId: string): Promise<SharedCacheFillSource> {
    const source = await this.sources.find(projectId);
    if (source === undefined) throw new RunEnvironmentProjectNotFound(projectId);
    return source;
  }

  private changed(projectId: string): Promise<void> {
    return this.events.publish(new SharedCacheChanged(projectId));
  }

  private inBackground(work: Promise<void>): void {
    void work.catch((error: unknown) => {
      this.logger.error("A Shared cache's work in the background failed.", error);
    });
  }
}

function neverFilled(projectId: string): SharedCache {
  return {
    projectId,
    contents: undefined,
    attemptedDigest: undefined,
    fillAsked: false,
    lastFailure: undefined,
  };
}

/** Why the Project's Shared cache can't be filled, in the user's words; none when it can. */
function problemsOf(source: SharedCacheFillSource): string[] {
  const { runEnvironmentOn, setting, missingCommands } = source;
  return [
    ...(runEnvironmentOn ? [] : ["The Shared cache is filled only while Run environment is On."]),
    ...(setting.commandKey === null
      ? ["Choose the command that fills the Shared cache first."]
      : []),
    ...missingCommands.map(
      (key) => `${key}, which the Shared cache's fill runs, isn't one of the Project's commands.`,
    ),
  ];
}

/** Why the commands' end is a failure; undefined when every one passed. */
function failureOf({ name, exitCode, endedBy }: ActionRunEnd): string | undefined {
  if (endedBy === "timeout") {
    return `${name} was still running after ${FILL_TIMEOUT_MS / 60_000} minutes, the most a fill may take.`;
  }
  return exitCode === 0 ? undefined : `${name} failed with exit code ${exitCode ?? "none"}.`;
}

/** The last lines of the log, masked as it was written; empty when there is none. */
async function endOf(logFile: string): Promise<string> {
  const handle = await open(logFile, "r").catch(() => undefined);
  if (handle === undefined) return "";
  try {
    const { size } = await handle.stat();
    const start = Math.max(0, size - FAILURE_OUTPUT_BYTES);
    const buffer = Buffer.alloc(size - start);
    await handle.read(buffer, 0, buffer.length, start);
    return buffer.toString("utf8").trimEnd().split(/\r?\n/).slice(-FAILURE_OUTPUT_LINES).join("\n");
  } finally {
    await handle.close();
  }
}
