import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { WORKSTATION_COMMAND_RUNS_LISTED } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { RefusedFolders } from "../../engine/index.js";
import { OFFICE_ENV_FILE } from "../../../platform/config/office-env-file.js";
import type { DomainEvent } from "../../../platform/events/domain-event.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import { aProject } from "../domain/project.fixtures.js";
import type { Project } from "../domain/project.js";
import { ProjectNotFound } from "../domain/project-not-found.js";
import { ProjectRefused } from "../domain/project-refused.js";
import { WorkstationCommandFinished } from "../domain/workstation-command-events.js";
import type { WorkstationCommandRunRecord } from "../domain/workstation-command-run.js";
import { CommandRunner, type CommandToRun, type FinishedCommand } from "../ports/command-runner.js";
import { WorkstationCommandRunRepository } from "../ports/workstation-command-run-repository.js";
import type { ProjectService } from "./project-service.js";
import { RUNS_LISTED, WorkstationCommands } from "./workstation-commands.js";

class FakeRunner extends CommandRunner {
  readonly ran: CommandToRun[] = [];
  constructor(private readonly finished: Partial<FinishedCommand> = {}) {
    super();
  }
  run(command: CommandToRun): Promise<FinishedCommand> {
    this.ran.push(command);
    return Promise.resolve({
      outcome: "passed",
      exitCode: 0,
      durationMs: 7,
      output: "",
      droppedOutputBytes: 0,
      ...this.finished,
    });
  }
}

class KeptRuns extends WorkstationCommandRunRepository {
  readonly kept: WorkstationCommandRunRecord[] = [];
  save(run: WorkstationCommandRunRecord): Promise<void> {
    this.kept.push(run);
    return Promise.resolve();
  }
  newest(projectId: string, limit: number): Promise<readonly WorkstationCommandRunRecord[]> {
    return Promise.resolve(
      this.kept
        .filter((run) => run.projectId === projectId)
        .toSorted((one, other) => other.startedAt.getTime() - one.startedAt.getTime())
        .slice(0, limit),
    );
  }
}

const OFFICE_DATA = "/data/the-office";

function commandsOver(
  runner: FakeRunner,
  projects: Project[],
  runs = new KeptRuns(),
  refusedFolders = new RefusedFolders(),
): { commands: WorkstationCommands; runs: KeptRuns; published: DomainEvent[] } {
  const service = {
    read: (id: string) => {
      const project = projects.find((each) => each.id === id);
      return project ? Promise.resolve(project) : Promise.reject(new ProjectNotFound(id));
    },
    list: () => Promise.resolve(projects),
  } as unknown as ProjectService;
  const events = new EventBus();
  const published: DomainEvent[] = [];
  events.subscribeToEveryEvent((event) => void published.push(event));
  const commands = new WorkstationCommands(
    service,
    runner,
    runs,
    events,
    new OfficeDataDirectory(OFFICE_DATA),
    refusedFolders,
  );
  return { commands, runs, published };
}

const request = {
  projectId: "admin-panel",
  commandLine: "uv tool install ruff",
  why: "ruff is missing",
  askedBy: { roleKey: "developer", name: "Dev" },
  threadId: "thread-1",
};

describe("WorkstationCommands", () => {
  it("refuses a command that names a folder kept from every Agent", async () => {
    const refusedFolders = new RefusedFolders();
    refusedFolders.registerSecretFolders({ folders: () => ["/srv/kept-back"] });
    const runner = new FakeRunner({ output: "" });
    const { commands } = commandsOver(runner, [aProject()], new KeptRuns(), refusedFolders);

    const problems = await commands.problemsOf("admin-panel", "cp -r /srv/kept-back /srv/open");

    expect(problems).toEqual([expect.stringContaining("/srv/kept-back, which holds secrets")]);
  });

  it("lists as many runs as the contract says", () => {
    expect(RUNS_LISTED).toBe(WORKSTATION_COMMAND_RUNS_LISTED);
  });

  it("runs the command in the home folder in the stripped environment, records it and announces it", async () => {
    const runner = new FakeRunner({ output: "installed\n" });
    const project = aProject({
      environment: {
        set: [{ name: "PROJECT_ONLY", value: "project-value", secret: false }],
        unset: [],
        prependPath: [],
      },
    });
    const { commands, runs, published } = commandsOver(runner, [project]);
    process.env["DATABASE_URL"] = "postgres://office:secret@localhost/office";

    const run = await commands.run({ ...request, approvedBy: "Ann", taskId: randomUUID() });

    const [ran] = runner.ran;
    expect(ran).toMatchObject({
      commandLine: "uv tool install ruff",
      folder: homedir(),
      timeoutMs: 30 * 60_000,
      inAgentBash: true,
    });
    expect(ran?.environment).not.toHaveProperty("PROJECT_ONLY");
    expect(ran?.environment).not.toHaveProperty("DATABASE_URL");
    expect(run).toMatchObject({
      projectId: "admin-panel",
      why: "ruff is missing",
      approvedBy: "Ann",
      outcome: "passed",
      exitCode: 0,
      durationMs: 7,
      output: "installed",
    });
    expect(runs.kept).toEqual([run]);
    expect(published).toEqual([expect.any(WorkstationCommandFinished)]);
    expect(published[0]).toMatchObject({ projectId: "admin-panel", runId: run.id });
  });

  it("hides the Project's Secret values in the output it keeps", async () => {
    const runner = new FakeRunner({ output: "token is s3cret-value-1\n" });
    const project = aProject({
      environment: {
        set: [{ name: "NPM_TOKEN", value: "s3cret-value-1", secret: true }],
        unset: [],
        prependPath: [],
      },
    });
    const { commands } = commandsOver(runner, [project]);

    const run = await commands.run(request);

    expect(run.output).toContain("[secret NPM_TOKEN]");
    expect(run.output).not.toContain("s3cret-value-1");
  });

  it("refuses a command the rules refuse, running and keeping nothing", async () => {
    const runner = new FakeRunner();
    const { commands, runs, published } = commandsOver(runner, [aProject()]);

    await expect(commands.run({ ...request, commandLine: "sudo apt install x" })).rejects.toThrow(
      ProjectRefused,
    );

    expect(runner.ran).toEqual([]);
    expect(runs.kept).toEqual([]);
    expect(published).toEqual([]);
  });

  it("finds problems with every Project's folder, the Office's data and its .env off limits", async () => {
    const { commands } = commandsOver(new FakeRunner(), [
      aProject(),
      aProject({ id: "other", path: "/srv/other" }),
    ]);

    expect(await commands.problemsOf("admin-panel", "ls /srv/other/src")).toHaveLength(1);
    expect(await commands.problemsOf("admin-panel", `ls ${OFFICE_DATA}/worktrees`)).toHaveLength(1);
    expect(await commands.problemsOf("admin-panel", `cat ${OFFICE_ENV_FILE}`)).toHaveLength(1);
    expect(await commands.problemsOf("admin-panel", `cat ${OFFICE_DATA}/engines/x`)).not.toEqual(
      [],
    );
    expect(
      await commands.problemsOf("admin-panel", `cat ${OFFICE_DATA}/server-keys/x`),
    ).not.toEqual([]);
    expect(await commands.problemsOf("admin-panel", "uv tool install ruff")).toEqual([]);
    await expect(commands.problemsOf("missing", "ls")).rejects.toThrow(ProjectNotFound);
  });

  it("lists the newest runs of the Project, newest first, at most the limit", async () => {
    const { commands } = commandsOver(new FakeRunner(), [aProject()]);
    for (let at = 0; at < WORKSTATION_COMMAND_RUNS_LISTED + 3; at++) {
      await commands.run({ ...request, threadId: `thread-${at}` });
    }

    const newest = await commands.newest("admin-panel");

    expect(newest).toHaveLength(WORKSTATION_COMMAND_RUNS_LISTED);
    const times = newest.map((run) => run.startedAt.getTime());
    expect(times).toEqual(times.toSorted((one, other) => other - one));
    await expect(commands.newest("missing")).rejects.toThrow(ProjectNotFound);
  });
});
