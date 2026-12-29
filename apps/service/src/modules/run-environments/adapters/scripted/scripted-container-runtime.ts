import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { PassThrough } from "node:stream";
import { parse as parseYaml } from "yaml";
import { LABEL, type Labels } from "../../domain/run-environment.js";
import {
  ContainerRuntime,
  ContainerRuntimeFailed,
  type AttachedProcess,
  type Attachment,
  type ComposeProject,
  type Execution,
  type ExecutionEnd,
  type ImageBuild,
  type LabelledImage,
  type LabelledResource,
  type Removal,
  type StreamedOutputMask,
  type VolumeCopy,
} from "../../ports/container-runtime.js";

/** Masks nothing, for a check whose Project has no Secret variables. */
export const NO_MASK: StreamedOutputMask = {
  chunks: () => ({ next: (chunk) => chunk, end: () => new Uint8Array() }),
};

/** What a scripted check does: its output, its exit code, and when and how it ends. */
export type ScriptedExecution = (execution: Execution) => Promise<{
  readonly output?: string;
  readonly exitCode: number | undefined;
  readonly endedBy?: ExecutionEnd["endedBy"];
}>;

/** A step a test has fail once. */
type FailingStep =
  "up" | "create" | "copy" | "remove volumes" | "build" | "exec" | "down" | "remove";

/** What an execution held running ends with. */
interface ExecutionResult {
  readonly output?: string;
  readonly exitCode: number | undefined;
  readonly endedBy?: ExecutionEnd["endedBy"];
}

/**
 * An attached program in memory: the test reads what the service wrote to its input (`written`),
 * prints to its output (`print`) and ends it (`end`), or the service stops it.
 */
export class ScriptedAttachedProcess implements AttachedProcess {
  readonly stdin = new PassThrough();
  readonly stdout = new PassThrough();
  readonly ended: Promise<ExecutionEnd>;
  /** Whether `stop()` ended it. */
  stopped = false;
  private readonly received: Buffer[] = [];
  private finish: ((end: ExecutionEnd) => void) | undefined;

  constructor(
    readonly projectName: string,
    readonly attachment: Attachment,
  ) {
    this.stdin.on("data", (chunk: Buffer) => {
      this.received.push(chunk);
    });
    this.ended = new Promise((resolve) => {
      this.finish = resolve;
    });
  }

  /** Everything the service wrote to its standard input so far. */
  written(): Buffer {
    return Buffer.concat(this.received);
  }

  /** Writes to its standard output, as the program prints. */
  print(chunk: Uint8Array | string): void {
    this.stdout.write(chunk);
  }

  /** Ends it as the program ending by itself, or killed with its container. */
  end(exitCode: number): void {
    this.endWith({ exitCode });
  }

  stop(): void {
    this.stopped = true;
    this.stdin.end();
    this.endWith({ exitCode: undefined, endedBy: "stop" });
  }

  private endWith(end: ExecutionEnd): void {
    if (this.finish === undefined) return;
    this.stdout.end();
    this.finish(end);
    this.finish = undefined;
  }
}

/** A `followLogs` going on: where it writes, and how it ends. */
interface Follower {
  readonly projectName: string;
  readonly service: string | undefined;
  readonly outputFile: string;
  readonly mask: StreamedOutputMask;
  readonly end: () => void;
}

/** The exit code `compose exec` ends with when its container is killed under it. */
const KILLED_EXIT_CODE = 137;

/**
 * A container runtime in memory, for tests and the end-to-end service (`src/e2e.ts`, which binds it
 * in place of the compose CLI, so it is built, not a fixture): it keeps the images built, each compose project's
 * state and the resources it made with their labels, records every step, and runs a check as
 * `onExec` says, by default printing nothing and exiting 0. For a Hosted Test instance it
 * publishes every port on `hostPort`, answers there while `answering`, keeps execs running after
 * `keepExecsRunning` until `endExecs`, their signal or the project is taken down, and writes
 * `emitLogs`' text to the project's log followers. A pairing environment's project is labelled by
 * its device's id, and a program attached in it reaches `onAttach` as one in a Task's does.
 */
export class ScriptedContainerRuntime extends ContainerRuntime {
  readonly images = new Map<string, Date>();
  readonly projects = new Map<string, { project: ComposeProject; state: "running" | "stopped" }>();
  readonly resources: LabelledResource[] = [];
  readonly builds: ImageBuild[] = [];
  readonly steps: string[] = [];
  /** Every project brought up, as `up` was given it, its CLI variables among them. */
  readonly upped: ComposeProject[] = [];
  /** Every execution run, as it was given. */
  readonly executions: Execution[] = [];
  onExec: ScriptedExecution = () => Promise.resolve({ exitCode: 0 });
  /** Every program attached, in order; `onAttach` is told of each as it starts. */
  readonly attached: ScriptedAttachedProcess[] = [];
  onAttach: (process: ScriptedAttachedProcess) => void = () => undefined;
  /** The port `publishedPort` answers for every service and container port. */
  hostPort = 49_153;
  /** Whether the app answers on `hostPort`, as `answers` tells the readiness check. */
  answering = true;
  private holdingExecs: ((execution: Execution) => boolean) | undefined;
  private readonly heldExecs: {
    readonly projectName: string;
    readonly end: (result: ExecutionResult) => void;
  }[] = [];
  private readonly followers: Follower[] = [];
  /** What each volume holds, by its name: the names of the volumes copied into it. */
  readonly copiedInto = new Map<string, string[]>();
  /** What `volumeSizeBytes` answers for every volume. */
  volumeBytes = 1024;
  /** The steps that fail next, by name, each once. */
  readonly failing = new Set<FailingStep>();
  private clock = 0;
  imageExists(image: string): Promise<boolean> {
    return Promise.resolve(this.images.has(image));
  }

  async buildImage(
    build: ImageBuild,
    outputFile: string,
    mask?: StreamedOutputMask,
  ): Promise<void> {
    this.steps.push(`build ${build.image}`);
    this.failOnce("build", `The image ${build.image} couldn't be built.`);
    this.builds.push(build);
    await write(outputFile, masked(mask, `built ${build.image}\n`));
    this.images.set(build.image, new Date(++this.clock * 1000));
  }

  async up(project: ComposeProject, outputFile: string, mask?: StreamedOutputMask): Promise<void> {
    this.steps.push(`up ${project.name}`);
    this.failOnce("up", `The compose project ${project.name} couldn't start.`);
    this.upped.push(project);
    await write(outputFile, masked(mask, `up ${project.name}\n`));
    await this.make(project);
    this.projects.set(project.name, { project, state: "running" });
  }

  async create(
    project: ComposeProject,
    outputFile: string,
    mask?: StreamedOutputMask,
  ): Promise<void> {
    this.steps.push(`create ${project.name}`);
    this.failOnce("create", `The compose project ${project.name} couldn't be made.`);
    await write(outputFile, masked(mask, `create ${project.name}\n`));
    await this.make(project);
    if (!this.projects.has(project.name)) {
      this.projects.set(project.name, { project, state: "stopped" });
    }
  }

  stop(projectName: string): Promise<void> {
    this.steps.push(`stop ${projectName}`);
    const known = this.projects.get(projectName);
    if (known) known.state = "stopped";
    this.endAttached(projectName);
    return Promise.resolve();
  }

  attach(project: ComposeProject, attachment: Attachment): Promise<AttachedProcess> {
    this.steps.push(`attach ${project.name}`);
    if (this.projects.get(project.name)?.state !== "running") {
      return Promise.reject(
        new ContainerRuntimeFailed(`The compose project ${project.name} isn't running.`),
      );
    }
    const attached = new ScriptedAttachedProcess(project.name, attachment);
    this.attached.push(attached);
    this.onAttach(attached);
    return Promise.resolve(attached);
  }

  /** What `userIdsOf` answers for every service and user: root's unless a test sets another. */
  userIds = "0:0";

  userIdsOf(project: ComposeProject, service: string, user?: string): Promise<string> {
    this.steps.push(`ids ${project.name} ${service}${user === undefined ? "" : ` ${user}`}`);
    if (this.projects.get(project.name)?.state !== "running") {
      return Promise.reject(
        new ContainerRuntimeFailed(`The compose project ${project.name} isn't running.`),
      );
    }
    return Promise.resolve(this.userIds);
  }

  async exec(
    project: ComposeProject,
    execution: Execution,
    outputFile: string,
  ): Promise<ExecutionEnd> {
    this.steps.push(`exec ${project.name}`);
    this.failOnce("exec", `The service ${execution.service} isn't running.`);
    if (this.projects.get(project.name)?.state !== "running") {
      throw new ContainerRuntimeFailed(`The compose project ${project.name} isn't running.`);
    }
    this.executions.push(execution);
    const { output, exitCode, endedBy } = this.holdingExecs?.(execution)
      ? await this.heldRunning(project.name, execution.signal)
      : await this.onExec(execution);
    // As the runtime streams it: masked, chunk by chunk.
    await write(outputFile, masked(execution.mask, output ?? ""));
    return { exitCode, ...(endedBy === undefined ? {} : { endedBy }) };
  }

  down(projectName: string, removal: Removal = {}): Promise<void> {
    this.steps.push(
      `down ${projectName}${removal.builtImages === true ? " with built images" : ""}${removal.keepVolumes === true ? " keeping volumes" : ""}`,
    );
    if (this.failing.delete("down")) {
      return Promise.reject(
        new ContainerRuntimeFailed(`The compose project ${projectName} couldn't be taken down.`),
      );
    }
    this.projects.delete(projectName);
    // Its containers are killed: what runs in them ends, and their logs with them.
    this.endHeld(projectName, { exitCode: KILLED_EXIT_CODE });
    this.endAttached(projectName);
    for (const follower of this.followers.filter((each) => each.projectName === projectName)) {
      follower.end();
    }
    this.removeWhere(
      ({ kind, id }) =>
        id.startsWith(`${projectName}_`) && !(removal.keepVolumes === true && kind === "volume"),
    );
    return Promise.resolve();
  }

  createVolume(name: string, labels: Labels): Promise<void> {
    this.steps.push(`volume ${name}`);
    if (!this.resources.some((resource) => resource.kind === "volume" && resource.id === name)) {
      this.resources.push({ kind: "volume", id: name, labels });
    }
    return Promise.resolve();
  }

  volumeExists(name: string): Promise<boolean> {
    return Promise.resolve(this.hasVolume(name));
  }

  copyVolume({ from, to }: VolumeCopy, signal?: AbortSignal): Promise<void> {
    this.steps.push(`copy ${from} into ${to}`);
    if (this.failing.delete("copy") || signal?.aborted === true || !this.hasVolume(from)) {
      return Promise.reject(new ContainerRuntimeFailed(`The volume ${from} couldn't be copied.`));
    }
    this.copiedInto.set(to, [...(this.copiedInto.get(to) ?? []), from]);
    return Promise.resolve();
  }

  volumeSizeBytes(): Promise<number> {
    return Promise.resolve(this.volumeBytes);
  }

  removeVolumes(names: readonly string[]): Promise<void> {
    if (names.length === 0) return Promise.resolve();
    this.steps.push(`remove volumes ${names.join(" ")}`);
    if (this.failing.delete("remove volumes")) {
      return Promise.reject(new ContainerRuntimeFailed("The volumes couldn't be removed."));
    }
    this.removeWhere(({ kind, id }) => kind === "volume" && names.includes(id));
    return Promise.resolve();
  }

  listByLabel(labels: Labels): Promise<readonly LabelledResource[]> {
    return Promise.resolve(this.resources.filter((resource) => carries(resource.labels, labels)));
  }

  removeByLabel(labels: Labels): Promise<void> {
    this.steps.push(`remove ${JSON.stringify(labels)}`);
    if (this.failing.delete("remove")) {
      return Promise.reject(
        new ContainerRuntimeFailed("The labelled resources couldn't be removed."),
      );
    }
    this.removeWhere((resource) => carries(resource.labels, labels));
    return Promise.resolve();
  }

  listImages(): Promise<readonly LabelledImage[]> {
    return Promise.resolve([...this.images].map(([name, createdAt]) => ({ name, createdAt })));
  }

  removeImage(image: string): Promise<void> {
    this.steps.push(`remove image ${image}`);
    this.images.delete(image);
    return Promise.resolve();
  }

  publishedPort(project: ComposeProject, service: string, containerPort: number): Promise<number> {
    this.steps.push(`port ${project.name} ${service} ${containerPort}`);
    if (this.projects.get(project.name)?.state !== "running") {
      return Promise.reject(
        new ContainerRuntimeFailed(`The compose project ${project.name} isn't running.`),
      );
    }
    return Promise.resolve(this.hostPort);
  }

  followLogs(
    project: ComposeProject,
    service: string | undefined,
    outputFile: string,
    mask: StreamedOutputMask,
    signal: AbortSignal,
  ): Promise<void> {
    this.steps.push(`logs ${project.name}${service === undefined ? "" : ` ${service}`}`);
    if (signal.aborted) return Promise.resolve();
    return new Promise((resolve) => {
      const follower: Follower = {
        projectName: project.name,
        service,
        outputFile,
        mask,
        end: () => {
          const index = this.followers.indexOf(follower);
          if (index >= 0) this.followers.splice(index, 1);
          signal.removeEventListener("abort", follower.end);
          resolve();
        },
      };
      this.followers.push(follower);
      signal.addEventListener("abort", follower.end, { once: true });
    });
  }

  /** Whether the app answers on the port, as a TCP connect to 127.0.0.1 would. */
  answers(port: number): Promise<boolean> {
    return Promise.resolve(this.answering && port === this.hostPort);
  }

  /** Writes the text, masked, to every log follower of the project, as its services print it. */
  async emitLogs(projectName: string, text: string): Promise<void> {
    for (const follower of this.followers.filter((each) => each.projectName === projectName)) {
      await write(follower.outputFile, masked(follower.mask, text));
    }
  }

  /**
   * Ends the log following of the project's service, or of the whole project when none is named,
   * as when the service ends on its own.
   */
  endService(projectName: string, service?: string): void {
    for (const follower of this.followers.filter(
      (each) =>
        each.projectName === projectName && (service === undefined || each.service === service),
    )) {
      follower.end();
    }
  }

  /**
   * From now on an exec keeps running, as an entry point does, until `endExecs`, `down` or its
   * signal aborts, as the compose CLI's does; only those `which` picks when given (as an entry
   * point, which has arguments), the rest by `onExec`.
   */
  keepExecsRunning(which: (execution: Execution) => boolean = () => true): void {
    this.holdingExecs = which;
  }

  /** Ends every exec held running in the project, as an entry point ending on its own. */
  endExecs(projectName: string, exitCode: number, output?: string): void {
    this.endHeld(projectName, { exitCode, ...(output === undefined ? {} : { output }) });
  }

  /** How many execs are held running in the project. */
  runningExecs(projectName: string): number {
    return this.heldExecs.filter((held) => held.projectName === projectName).length;
  }

  /** A resource left from another run of The Office, as the startup sweep finds it. */
  leave(resource: LabelledResource): void {
    this.resources.push(resource);
  }

  /** Runs until `endExecs`, `down`, or its signal aborts, which ends it as stopped. */
  private heldRunning(
    projectName: string,
    signal: AbortSignal | undefined,
  ): Promise<ExecutionResult> {
    if (signal?.aborted) return Promise.resolve({ exitCode: undefined, endedBy: "stop" });
    return new Promise((resolve) => {
      const stopped = (): void => {
        const index = this.heldExecs.indexOf(held);
        if (index >= 0) this.heldExecs.splice(index, 1);
        resolve({ exitCode: undefined, endedBy: "stop" });
      };
      const held = {
        projectName,
        end: (result: ExecutionResult): void => {
          signal?.removeEventListener("abort", stopped);
          resolve(result);
        },
      };
      this.heldExecs.push(held);
      signal?.addEventListener("abort", stopped, { once: true });
    });
  }

  private endHeld(projectName: string, result: ExecutionResult): void {
    for (let index = this.heldExecs.length - 1; index >= 0; index--) {
      const held = this.heldExecs[index];
      if (held?.projectName !== projectName) continue;
      this.heldExecs.splice(index, 1);
      held.end(result);
    }
  }

  /** Its containers stop: every program attached in them ends as killed. */
  private endAttached(projectName: string): void {
    for (const attached of this.attached.filter((each) => each.projectName === projectName)) {
      attached.end(KILLED_EXIT_CODE);
    }
  }

  /** Makes the project's resources, and the volumes its compose files declare that aren't there. */
  private async make(project: ComposeProject): Promise<void> {
    if (!this.projects.has(project.name)) this.resources.push(...resourcesOf(project));
    for (const volume of await declaredVolumesOf(project)) {
      const id = `${project.name}_${volume}`;
      if (!this.hasVolume(id)) {
        this.resources.push({ kind: "volume", id, labels: labelsOf(project) });
      }
    }
  }

  private hasVolume(name: string): boolean {
    return this.resources.some(({ kind, id }) => kind === "volume" && id === name);
  }

  private failOnce(step: FailingStep, message: string): void {
    if (this.failing.delete(step)) throw new ContainerRuntimeFailed(message);
  }

  private removeWhere(matches: (resource: LabelledResource) => boolean): void {
    for (let index = this.resources.length - 1; index >= 0; index--) {
      const resource = this.resources[index];
      if (resource === undefined || !matches(resource)) continue;
      this.resources.splice(index, 1);
      if (resource.kind === "volume") this.copiedInto.delete(resource.id);
    }
  }
}

/** A compose project's network, and a container per service, labelled as the override says. */
function resourcesOf(project: ComposeProject): LabelledResource[] {
  return [
    { kind: "network", id: `${project.name}_default`, labels: labelsOf(project) },
    ...project.services.map((service) => ({
      kind: "container" as const,
      id: `${project.name}_${service}`,
      labels: labelsOf(project),
    })),
  ];
}

/** The project's own volumes, as its compose files declare them; those of other projects left out. */
async function declaredVolumesOf(project: ComposeProject): Promise<Set<string>> {
  const names = new Set<string>();
  for (const file of project.files) {
    const compose = parseYaml(await readFile(file, "utf8"), { merge: true }) as {
      readonly volumes?: Readonly<Record<string, { readonly external?: boolean } | null>>;
    } | null;
    for (const [name, settings] of Object.entries(compose?.volumes ?? {})) {
      if (settings?.external !== true) names.add(name);
    }
  }
  return names;
}

/** The labels The Office put on the project, read back from its name's parts. */
function labelsOf(project: ComposeProject): Labels {
  const hosted = /^office-([^-]+)-test-(.+)$/.exec(project.name);
  if (hosted !== null) {
    const [, instance = "", testInstance = ""] = hosted;
    return {
      "office.managed": "true",
      "office.instance": instance,
      [LABEL.testInstance]: testInstance,
    };
  }
  const actionRun = /^office-([^-]+)-action-(.+)$/.exec(project.name);
  if (actionRun !== null) {
    const [, instance = "", runId = ""] = actionRun;
    return { "office.managed": "true", "office.instance": instance, [LABEL.actionRun]: runId };
  }
  const pairing = /^office-([^-]+)-pairing-(.+)$/.exec(project.name);
  if (pairing !== null) {
    const [, instance = "", deviceId = ""] = pairing;
    return { "office.managed": "true", "office.instance": instance, [LABEL.pairing]: deviceId };
  }
  const [, instance = "", ...task] = project.name.split("-");
  return { "office.managed": "true", "office.instance": instance, "office.task": task.join("-") };
}

function carries(have: Labels, wanted: Labels): boolean {
  return Object.entries(wanted).every(([name, value]) => have[name] === value);
}

/** The text as the runtime streams it to a file: masked, chunk by chunk. */
function masked(mask: StreamedOutputMask | undefined, text: string): Buffer {
  const bytes = Buffer.from(text, "utf8");
  if (mask === undefined) return bytes;
  const chunks = mask.chunks();
  return Buffer.concat([chunks.next(bytes), chunks.end()].map((chunk) => Buffer.from(chunk)));
}

async function write(file: string, text: string | Buffer): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  await appendFile(file, text);
}
