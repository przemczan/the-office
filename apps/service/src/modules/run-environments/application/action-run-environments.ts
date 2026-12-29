import { Injectable, Logger } from "@nestjs/common";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { stringify as stringifyYaml } from "yaml";
import {
  DEFINITION_FOLDER,
  SHARED_CACHE_LABEL,
  type RunEnvironmentDefinition,
} from "../domain/run-environment-definition.js";
import { RunEnvironmentRefused } from "../domain/run-environment-refused.js";
import {
  actionRunLabels,
  actionRunOverrideOf,
  actionRunProjectNameOf,
  commandBeforeScript,
  commandVariables,
  LABEL,
  projectVariableNameProblems,
  type CommandEnvironment,
  type InstallVariable,
} from "../domain/run-environment.js";
import {
  ContainerRuntime,
  ContainerRuntimeFailed,
  type AttachedProcess,
  type ComposeProject,
  type StreamedOutputMask,
} from "../ports/container-runtime.js";
import { RunEnvironmentSettings } from "../ports/run-environment-settings.js";
import { CheckoutHandOver } from "./checkout-hand-over.js";
import { ComposeProjectLifecycle } from "./compose-project-lifecycle.js";
import { readDefinitionIn } from "./definition-files.js";
import { HostCores } from "./host-cores.js";
import { RunEnvironmentFolders } from "./run-environment-folders.js";
import { note, RunEnvironmentImages } from "./run-environment-images.js";
import {
  attachedIn,
  refusingOnRuntimeFailure,
  type RunEnvironmentAttachment,
} from "./runtime-steps.js";
import { ServiceOwner } from "./service-owner.js";
import { SharedCacheCopies } from "./shared-cache-copies.js";

/** What an Action's Project command run is run from (spec §2.15, "Where a run runs"). */
export interface ActionRunStart {
  /** The Action run's id, a uuid. */
  readonly runId: string;
  readonly projectId: string;
  /** The run's checkout, an absolute path: the one host folder mounted, at its own path. */
  readonly checkout: string;
  /** The commands before it, then the command itself last, run one after another by `exec`. */
  readonly commands: readonly { readonly name: string; readonly commandLine: string }[];
  /**
   * The Project's environment and Secret variables with what The Office sets over them, as a
   * Task's check gets them: each value by its carrier, never in a command line.
   */
  readonly environment: CommandEnvironment;
  /** The Project's install command, Install inputs and variables, for its image. */
  readonly installCommand: string | undefined;
  readonly installInputs: readonly string[];
  readonly installVariables: readonly InstallVariable[];
  /** Mounts the Office device helper's folder, as for an Action that names a device. */
  readonly withDeviceHelper?: boolean;
  /** An absolute path: everything the run prints is appended there, masked. */
  readonly logFile: string;
  readonly mask: StreamedOutputMask;
  /** How long the commands may take together, the image's build and the start left out. */
  readonly timeoutMs: number;
  /** Ends the run: what it started is removed, and it answers as stopped. */
  readonly signal?: AbortSignal;
  /**
   * Told of the run's environment once it is up and the checkout is the checks' user's, before the
   * commands, as to hold a Project device there (spec §2.13, "One environment at a time"). What it
   * answers is used until the commands end; a `RunEnvironmentRefused` it throws refuses the run in
   * its words, nothing run.
   */
  readonly onEnvironment?: (
    environment: RunningActionEnvironment,
  ) => Promise<ActionRunEnvironmentUse>;
  /**
   * Makes the run a fill of the Project's Shared cache (spec §5.5, "The Shared cache"): its
   * labelled volumes start empty, and once every command has passed its services are stopped and
   * this is told of the volumes, which go as it answers. A definition that labels none is refused.
   */
  readonly onSharedCacheFilled?: (filled: FilledSharedCache) => Promise<void>;
}

/** What a fill's commands left, its containers gone. */
export interface FilledSharedCache {
  /** Each labelled volume by its name in the compose file, and the name the runtime has it by. */
  readonly volumes: readonly { readonly name: string; readonly runtimeName: string }[];
  /** The Project's image. */
  readonly image: string;
}

/** An Action run's compose project while it runs, as `ActionRunStart.onEnvironment` is told of it. */
export interface RunningActionEnvironment {
  /** The `<uid>:<gid>` of the user its commands run as (the definition's, else the service's own). */
  readonly checksUser: string;
  /** Aborted as the run is stopped, or once its commands have ended, before the release. */
  readonly signal: AbortSignal;
  /**
   * Starts the program in the definition's service, as the checks' user unless `asRoot`, its
   * standard error appended to the run's log unless the attachment names a file; nothing once the
   * run is stopped or its environment removed.
   */
  attach(attachment: RunEnvironmentAttachment): Promise<AttachedProcess | undefined>;
}

/** What `ActionRunStart.onEnvironment` answers: its variables, and how its use ends. */
export interface ActionRunEnvironmentUse {
  /**
   * Given to every command after the Project's environment, as its variables are: each by its
   * carrier, never in a command line. One the Project sets too takes this value.
   */
  readonly variables: readonly { readonly name: string; readonly value: string }[];
  /**
   * Run once after the commands end, however they end, the run's stop included, and before the
   * environment is removed; a failure is only logged.
   */
  release(): Promise<void>;
}

/** How the commands ended: on the first that didn't end with 0, else on the last. */
export interface ActionRunEnd {
  /** The command it ended on, by its name. */
  readonly name: string;
  /** Only when it ended by itself. */
  readonly exitCode: number | undefined;
  /** It ran past the run's time, or the run was stopped. */
  readonly endedBy?: "timeout" | "stop";
}

/** An Action run's id, which names its folder and its compose project. */
const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9-]*$/;

/** The name of the compose file The Office puts over the checkout's. */
const OVERRIDE_FILE = "office-override.yaml";

/** The file, beside the override, that says how to give the checkout back as the run ends. */
const HAND_BACK_FILE = "checkout-hand-back.json";

const STOPPED = "The Action run was stopped.";

/**
 * Action runs' Project command runs with the Project's Run environment On (spec §5.5, "An Action
 * run's checkout"): each its own compose project, `office-<office>-action-<run id>`, from the
 * checkout's own `.devcontainer/` on the Project's image, the checkout alone mounted, nothing
 * published, the Office-wide limits on every service, labelled `office.action-run`; its commands
 * run by `exec` in the definition's service; removed with its volumes however the run ends. It
 * takes no Run environments at once slot and isn't Office-updates' busy work: Actions at once
 * limits it.
 */
@Injectable()
export class ActionRunEnvironments {
  private readonly logger = new Logger(ActionRunEnvironments.name);
  /** Each run started and not ended: aborted as it stops. */
  private readonly running = new Map<string, AbortController>();
  /** Each run's last removal, which the next one waits for. */
  private readonly removals = new Map<string, Promise<void>>();
  /** Each run's `onEnvironment` use not yet released, which its removal releases first. */
  private readonly releases = new Map<string, () => Promise<void>>();
  private readonly handOver: CheckoutHandOver;
  private readonly lifecycle: ComposeProjectLifecycle;

  constructor(
    private readonly runtime: ContainerRuntime,
    private readonly images: RunEnvironmentImages,
    private readonly folders: RunEnvironmentFolders,
    private readonly settings: RunEnvironmentSettings,
    private readonly hostCores: HostCores,
    serviceOwner: ServiceOwner,
    private readonly sharedCacheCopies: SharedCacheCopies,
  ) {
    this.handOver = new CheckoutHandOver(runtime, serviceOwner, this.logger);
    this.lifecycle = new ComposeProjectLifecycle(runtime, folders.instance, this.logger);
  }

  /**
   * Builds the Project's image, brings the run's compose project up, gives the checkout to the
   * checks' user, tells `onEnvironment` of it, then runs the commands one after another, each named
   * in the log first; then releases what `onEnvironment` answered and removes the compose project
   * with its volumes, however the run ended. Refuses with why, in the
   * user's words (an invalid `.devcontainer/` with its problems), when it couldn't run.
   */
  async run(start: ActionRunStart): Promise<ActionRunEnd> {
    if (!RUN_ID.test(start.runId)) {
      throw new RunEnvironmentRefused([`${start.runId} isn't an Action run's id.`]);
    }
    if (this.running.has(start.runId)) {
      throw new RunEnvironmentRefused([`The Action run ${start.runId} is already running.`]);
    }
    if (start.commands.length === 0) {
      throw new RunEnvironmentRefused(["The Action run has no command to run."]);
    }
    const stopping = new AbortController();
    this.running.set(start.runId, stopping);
    const stopped = (): void => stopping.abort();
    start.signal?.addEventListener("abort", stopped, { once: true });
    // Until its removal begins, which forgets it, or it is stopped.
    const live = (): boolean =>
      this.running.get(start.runId) === stopping && !stopping.signal.aborted;
    try {
      if (start.signal?.aborted) stopping.abort();
      return await this.ran(start, stopping.signal, live);
    } catch (error) {
      if (error instanceof ContainerRuntimeFailed) {
        throw new RunEnvironmentRefused([error.message], start.logFile);
      }
      throw error;
    } finally {
      start.signal?.removeEventListener("abort", stopped);
      await this.stop(start.runId).catch((stopError: unknown) => {
        this.logger.warn(`The Action run ${start.runId} wasn't cleaned up.`, stopError);
      });
    }
  }

  /**
   * Ends the run's commands and takes its compose project down with its volumes, orphans and the
   * images compose built for it, then removes whatever still carries its label, and its files.
   * Stopping one not running, or stopped already, does the same and finds nothing.
   */
  stop(runId: string): Promise<void> {
    if (!RUN_ID.test(runId)) return Promise.resolve();
    const running = this.running.get(runId);
    this.running.delete(runId);
    running?.abort();
    const previous = this.removals.get(runId) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(() => this.removeNow(runId));
    const settled = next.catch(() => undefined);
    this.removals.set(runId, settled);
    // oxlint-disable-next-line office/caught-voided-calls -- settled never rejects
    void settled.finally(() => {
      if (this.removals.get(runId) === settled) this.removals.delete(runId);
    });
    return next;
  }

  /**
   * As The Office starts: removes every Action run's compose project of this Office the runtime
   * still holds and their files, whatever their id, but those of runs started since; one run's
   * failure is only logged, the others removed all the same.
   */
  async sweep(): Promise<void> {
    const ids = new Set([
      ...(await this.lifecycle.labelled(LABEL.actionRun)),
      ...(await this.lifecycle.withFiles(this.folders.actionRuns)),
    ]);
    await this.lifecycle.eachOf(
      ids,
      (runId) => `The Action run ${runId}`,
      async (runId) => {
        if (!this.running.has(runId)) await this.stop(runId);
      },
    );
  }

  private async ran(
    start: ActionRunStart,
    stopping: AbortSignal,
    live: () => boolean,
  ): Promise<ActionRunEnd> {
    const problems = projectVariableNameProblems(start.environment.set.map(({ name }) => name));
    if (problems.length > 0) throw new RunEnvironmentRefused(problems, start.logFile);
    const definition = await this.definitionIn(start.checkout, start.logFile);
    refuseWhenStopped(stopping, start.logFile);
    if (start.onSharedCacheFilled !== undefined && definition.sharedCacheVolumes.length === 0) {
      throw new RunEnvironmentRefused(
        [`No volume in the Project's compose file has the label ${SHARED_CACHE_LABEL}: "true".`],
        start.logFile,
      );
    }

    await note(start.logFile, "Building the run environment's image.");
    const image = await refusingOnRuntimeFailure(
      start.logFile,
      "The run environment's image couldn't be built.",
      () =>
        this.images.imageFor(
          { ...start, worktree: start.checkout },
          definition,
          start.logFile,
          start.mask,
        ),
    );
    refuseWhenStopped(stopping, start.logFile);

    const { limits } = await this.settings.read();
    const override = actionRunOverrideOf(
      definition,
      {
        runId: start.runId,
        projectId: start.projectId,
        checkout: start.checkout,
        deviceHelperFolder: start.withDeviceHelper === true ? this.folders.deviceHelper : undefined,
      },
      image,
      this.folders.instance,
      limits,
      this.hostCores.count,
    );
    const project = projectOf(
      start,
      this.folders.instance,
      definition,
      await this.overrideFileOf(start.runId, override),
    );
    if (start.withDeviceHelper === true)
      await mkdir(this.folders.deviceHelper, { recursive: true });

    await note(start.logFile, `Starting ${project.name}.`);
    await refusingOnRuntimeFailure(
      start.logFile,
      "The run environment couldn't start.",
      async () => {
        if (start.onSharedCacheFilled === undefined) {
          await this.sharedCacheCopies.copyInto({
            projectId: start.projectId,
            project,
            sharedCacheVolumes: definition.sharedCacheVolumes,
            image,
            folder: this.folders.actionRunFolder(start.runId),
            outputFile: start.logFile,
            mask: start.mask,
            signal: stopping,
          });
        }
        refuseWhenStopped(stopping, start.logFile);
        await this.runtime.up(project, start.logFile, start.mask);
      },
    );
    refuseWhenStopped(stopping, start.logFile);
    await this.handOver.toChecksUser(
      {
        checkout: start.checkout,
        logFile: start.logFile,
        mask: start.mask,
        handBackFile: this.handBackFileOf(start.runId),
        stoppedWords: STOPPED,
      },
      project,
      definition,
      stopping,
    );
    const environment: CommandEnvironment = {
      ...start.environment,
      set: [
        ...start.environment.set,
        ...(await this.usedVariables(start, project, definition, stopping, live)),
      ],
    };

    // The commands share the run's time.
    const deadline = Date.now() + start.timeoutMs;
    let ended: ActionRunEnd | undefined;
    for (const { name, commandLine } of start.commands) {
      await note(start.logFile, `Running ${name}.`);
      const { exitCode, endedBy } = await this.runtime.exec(
        project,
        {
          service: definition.service,
          ...(definition.user === undefined ? {} : { user: definition.user }),
          script: commandBeforeScript(start.checkout, commandLine, environment),
          variables: commandVariables(environment),
          mask: start.mask,
          timeoutMs: Math.max(1, deadline - Date.now()),
          signal: stopping,
        },
        start.logFile,
      );
      const stoppedNow = stopping.aborted ? "stop" : endedBy;
      ended =
        stoppedNow === undefined ? { name, exitCode } : { name, exitCode, endedBy: stoppedNow };
      if (stoppedNow !== undefined || exitCode !== 0) return ended;
    }
    if (start.onSharedCacheFilled !== undefined) {
      // Given back while the services still run, as the removal can't once they are gone.
      await this.handOver.back(this.handBackFileOf(start.runId), `the fill ${start.runId}`);
      await rm(this.handBackFileOf(start.runId), { force: true });
      // Nothing may still write to the volumes, or hold a lock in them, as they are copied.
      await this.runtime.down(project.name, { keepVolumes: true });
      refuseWhenStopped(stopping, start.logFile);
      await start.onSharedCacheFilled({
        volumes: definition.sharedCacheVolumes.map((name) => ({
          name,
          runtimeName: `${project.name}_${name}`,
        })),
        image,
      });
    }
    return ended as ActionRunEnd;
  }

  /**
   * Tells `onEnvironment` of the running environment and keeps its use's release for the removal;
   * answers its variables, none without a hook. Refuses in the hook's words when it refuses.
   */
  private async usedVariables(
    start: ActionRunStart,
    project: ComposeProject,
    definition: RunEnvironmentDefinition,
    stopping: AbortSignal,
    live: () => boolean,
  ): Promise<CommandEnvironment["set"]> {
    if (start.onEnvironment === undefined) return [];
    const checksUser = await refusingOnRuntimeFailure(
      start.logFile,
      "The checks' user couldn't be read in the run environment.",
      () => this.runtime.userIdsOf(project, definition.service, definition.user),
    );
    refuseWhenStopped(stopping, start.logFile);
    let use: ActionRunEnvironmentUse;
    try {
      use = await start.onEnvironment({
        checksUser,
        signal: stopping,
        attach: (attachment) =>
          live()
            ? attachedIn(this.runtime, project, definition, attachment, start.logFile)
            : Promise.resolve(undefined),
      });
    } catch (error) {
      if (!(error instanceof RunEnvironmentRefused)) throw error;
      throw new RunEnvironmentRefused(error.reasons, error.outputFile ?? start.logFile);
    }
    // Kept even when stopped meanwhile: the removal releases it, however the run ends.
    this.releases.set(start.runId, use.release.bind(use));
    refuseWhenStopped(stopping, start.logFile);
    return use.variables;
  }

  private async definitionIn(checkout: string, logFile: string): Promise<RunEnvironmentDefinition> {
    const reading = await readDefinitionIn(checkout);
    if (reading.value === undefined) {
      throw new RunEnvironmentRefused(
        ["The run environment definition on this branch isn't valid.", ...reading.problems],
        logFile,
      );
    }
    return reading.value;
  }

  /** Writes the run's override into its own folder; answers the file. */
  private async overrideFileOf(runId: string, override: Record<string, unknown>): Promise<string> {
    const folder = this.folders.actionRunFolder(runId);
    await mkdir(folder, { recursive: true });
    const overrideFile = join(folder, OVERRIDE_FILE);
    await writeFile(overrideFile, stringifyYaml(override));
    return overrideFile;
  }

  private handBackFileOf(runId: string): string {
    return join(this.folders.actionRunFolder(runId), HAND_BACK_FILE);
  }

  private async removeNow(runId: string): Promise<void> {
    // Its use ends first, while the environment still runs.
    const release = this.releases.get(runId);
    this.releases.delete(runId);
    if (release !== undefined) {
      try {
        await release();
      } catch (error) {
        this.logger.warn(
          `The Action run ${runId}'s use of its environment didn't end cleanly.`,
          error,
        );
      }
    }
    await this.handOver.back(this.handBackFileOf(runId), `the Action run ${runId}`);
    await this.lifecycle.remove({
      name: actionRunProjectNameOf(this.folders.instance, runId),
      labels: actionRunLabels(this.folders.instance, runId),
      folder: this.folders.actionRunFolder(runId),
      removal: { builtImages: true },
      what: `The Action run ${runId}`,
    });
  }
}

function refuseWhenStopped(stopping: AbortSignal, logFile: string): void {
  if (stopping.aborted) throw new RunEnvironmentRefused([STOPPED], logFile);
}

/**
 * The compose project of the run: the checkout's compose files with The Office's over them, the
 * definition's services; no variable in the CLI's environment, as each command takes its own.
 */
function projectOf(
  start: Pick<ActionRunStart, "runId" | "checkout">,
  instance: string,
  definition: RunEnvironmentDefinition,
  overrideFile: string,
): ComposeProject {
  return {
    name: actionRunProjectNameOf(instance, start.runId),
    files: [...definition.composeFiles.map((file) => join(start.checkout, file)), overrideFile],
    projectDirectory: join(start.checkout, DEFINITION_FOLDER),
    services: [...definition.runServices],
    variables: {},
  };
}
