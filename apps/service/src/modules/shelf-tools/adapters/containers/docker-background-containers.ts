import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import {
  RUN_FILES_MEGABYTES,
  RUN_MEMORY_MEGABYTES,
  RUN_PROCESSES,
  RUN_PROCESSORS,
} from "../../domain/background-limits.js";
import {
  BackgroundContainers,
  ContainersUnavailable,
  type BackgroundEnd,
  type BackgroundOffice,
  type BackgroundProgram,
} from "../../ports/background-containers.js";
import { BOOTSTRAP, officeClock } from "./background-runner.js";
import { converse, RUN_LIMITS } from "./runner-conversation.js";

const execute = promisify(execFile);

/** The official slim Node image The Office's own image is built from, at the same digest. */
export const BACKGROUND_IMAGE =
  "node:22.23.4-trixie-slim@sha256:be1e2a3dc2c4fd68cdfadad2a696a280e0d2749098bee509230174d72fb768c6";

/** The label a background run's container carries beside The Office's own, with the run's id. */
export const BACKGROUND_RUN_LABEL = "office.background-run";

const COMMAND_MS = 30_000;
const PULL_MS = 10 * 60_000;
/** Below the container's memory, so Node gives up by itself before the system ends it. */
const NODE_HEAP_MEGABYTES = 192;
/** Past all The Office gives a run: the container ends by itself when The Office went without ending it. */
const CONTAINER_SECONDS = (RUN_LIMITS.startMs + RUN_LIMITS.runMs) / 1000 + 30;

/** The docker CLI sets these in every container from its own settings, a proxy's sign-in with them. */
const PROXY_VARIABLES = ["HTTP_PROXY", "HTTPS_PROXY", "FTP_PROXY", "NO_PROXY", "ALL_PROXY"].flatMap(
  (name) => [name, name.toLowerCase()],
);

export type OfficeLabels = Readonly<Record<string, string>>;

/** `docker run`'s arguments for one background run (spec §2.19, "Its isolation"). */
export function containerArguments(
  name: string,
  runId: string,
  labels: OfficeLabels,
): readonly string[] {
  const allLabels = Object.entries({ ...labels, [BACKGROUND_RUN_LABEL]: runId });
  return [
    "run",
    "--rm",
    "--interactive",
    "--pull=never",
    `--name=${name}`,
    ...allLabels.map(([label, value]) => `--label=${label}=${value}`),
    "--network=none",
    "--ipc=none",
    "--read-only",
    `--tmpfs=/tool:rw,noexec,nosuid,nodev,size=${RUN_FILES_MEGABYTES}m,mode=1777`,
    "--workdir=/tool",
    "--user=65534:65534",
    "--cap-drop=ALL",
    "--security-opt=no-new-privileges",
    `--memory=${RUN_MEMORY_MEGABYTES}m`,
    // The same as the memory, so none of it goes to swap.
    `--memory-swap=${RUN_MEMORY_MEGABYTES}m`,
    `--cpus=${RUN_PROCESSORS}`,
    `--pids-limit=${RUN_PROCESSES}`,
    // Else Docker keeps all the tool writes in a file on the workstation.
    "--log-driver=none",
    "--hostname=tool",
    ...PROXY_VARIABLES.map((variable) => `--env=${variable}=`),
    `--env=TZ=${officeClock().TZ}`,
    // The container's first process, which the tool can't end. As the first itself, Node out of
    // memory would end as if it crashed, since the system ignores its abort there.
    "--entrypoint=timeout",
    BACKGROUND_IMAGE,
    "--signal=KILL",
    String(CONTAINER_SECONDS),
    "node",
    `--max-old-space-size=${NODE_HEAP_MEGABYTES}`,
    "-e",
    BOOTSTRAP,
  ];
}

/** Background runs in containers of the workstation's Docker, driven with the docker CLI on PATH. */
export class DockerBackgroundContainers extends BackgroundContainers {
  private pull: Promise<void> | undefined;

  /** `labels` mark what this Office creates, so it never removes another's. */
  constructor(private readonly labels: OfficeLabels) {
    super();
  }

  prepare(): Promise<void> {
    this.pull ??= this.pullUnlessThere().finally(() => (this.pull = undefined));
    return this.pull;
  }

  async run(
    program: BackgroundProgram,
    office: BackgroundOffice,
    signal: AbortSignal,
  ): Promise<BackgroundEnd> {
    await this.prepare();
    if (signal.aborted) return { kind: "stopped" };
    const name = `office-background-${program.runId}`;
    const child = spawn("docker", containerArguments(name, program.runId, this.labels), {
      stdio: "pipe",
    });
    return converse(child, program, office, signal, async () => {
      // Usually gone by itself already, as `--rm` removes it.
      await execute("docker", ["rm", "--force", name], { timeout: COMMAND_MS }).catch(
        () => undefined,
      );
      // It would hand a softer signal on to the container and wait, for good if Docker hangs.
      child.kill("SIGKILL");
    });
  }

  async removeLeftovers(): Promise<void> {
    const filters = Object.entries(this.labels).map(([label, value]) => `label=${label}=${value}`);
    const listed = await docker(
      [
        "ps",
        "--all",
        "--quiet",
        ...[...filters, `label=${BACKGROUND_RUN_LABEL}`].map((filter) => `--filter=${filter}`),
      ],
      COMMAND_MS,
    );
    const ids = listed.split("\n").filter(Boolean);
    if (ids.length > 0) await docker(["rm", "--force", ...ids], COMMAND_MS);
  }

  private async pullUnlessThere(): Promise<void> {
    const isThere = await execute("docker", ["image", "inspect", BACKGROUND_IMAGE], {
      timeout: COMMAND_MS,
    }).then(
      () => true,
      () => false,
    );
    if (!isThere) await docker(["pull", "--quiet", BACKGROUND_IMAGE], PULL_MS);
  }
}

async function docker(args: readonly string[], timeout: number): Promise<string> {
  try {
    return (await execute("docker", args, { timeout })).stdout;
  } catch (error) {
    const { stderr, message } = error as Error & { readonly stderr?: string };
    throw new ContainersUnavailable(stderr?.trim() || message);
  }
}
