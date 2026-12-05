import { describe, expect, it } from "vitest";
import { RUN_EVERY_CALL, anOfficeToolCall } from "../../../engine/index.fixtures.js";
import { OfficeToolRegistry } from "../../../engine/index.js";
import type { RoleCards } from "../../../people/index.js";
import type {
  ProjectService,
  WorkstationCommandRunRecord,
  WorkstationCommandRequest,
  WorkstationCommands,
} from "../../../projects/index.js";
import type { HeldCall, HeldCallOutcome, HeldCalls } from "../../application/held-calls.js";
import { SessionStops } from "../../application/session-stops.js";
import { RUN_WORKSTATION_COMMAND_TOOL } from "../../domain/session-instructions.js";
import { aThread } from "../../domain/thread.fixtures.js";
import type { Thread } from "../../domain/thread.js";
import type { ThreadRepository } from "../../ports/thread-repository.js";
import { WorkstationCommandOfficeTools } from "./workstation-command-office-tools.js";

const SESSION = "session-1";
const PROJECT = "project-1";
const COMMAND = "curl -LsSf https://astral.sh/uv/install.sh | sh";

function aRun(fields: Partial<WorkstationCommandRunRecord> = {}): WorkstationCommandRunRecord {
  return {
    outcome: "passed",
    exitCode: 0,
    durationMs: 4000,
    output: "installed uv\n",
    ...fields,
  } as WorkstationCommandRunRecord;
}

interface Setup {
  readonly thread?: Thread;
  readonly problems?: readonly string[];
  readonly outcome?: HeldCallOutcome;
  readonly run?: WorkstationCommandRunRecord;
}

function setup({
  thread = aThread(),
  problems = [],
  outcome = { kind: "proceed", roleKey: "devops" },
  run = aRun(),
}: Setup = {}) {
  const holds: { group: string; request: HeldCall }[] = [];
  const runs: WorkstationCommandRequest[] = [];
  const registry = new OfficeToolRegistry();
  new WorkstationCommandOfficeTools(
    registry,
    {
      find: (id: string) =>
        Promise.resolve(id === "gone" ? undefined : { id, name: "Crypto Bot", baseBranch: "main" }),
    } as unknown as ProjectService,
    {
      problemsOf: () => Promise.resolve(problems),
      run: (request: WorkstationCommandRequest) => {
        runs.push(request);
        return Promise.resolve(run);
      },
    } as unknown as WorkstationCommands,
    {
      holdForGroup: (group: string, _label: string, request: HeldCall) => {
        holds.push({ group, request });
        return Promise.resolve(outcome);
      },
    } as unknown as HeldCalls,
    {
      findBySession: (id: string) => Promise.resolve(id === SESSION ? thread : undefined),
    } as unknown as ThreadRepository,
    {
      find: (roleKey: string) =>
        Promise.resolve({ card: { name: roleKey === "cto" ? "Michael" : "Dwight" } }),
    } as unknown as RoleCards,
    new SessionStops(),
  ).onModuleInit();
  const [tool] = registry.named([RUN_WORKSTATION_COMMAND_TOOL], RUN_EVERY_CALL);
  if (!tool) throw new Error("run_workstation_command is not registered.");
  const call = (input: { project?: string; commandLine?: string } = {}) =>
    tool.run(
      { project: PROJECT, commandLine: COMMAND, why: "uv is missing.", ...input },
      anOfficeToolCall(SESSION),
    );
  return { call, holds, runs };
}

describe("the run_workstation_command tool", () => {
  it("refuses a command the rules refuse, with every reason, before holding it", async () => {
    const { call, holds, runs } = setup({ problems: ["It uses sudo.", "It runs apt."] });

    const result = await call({ commandLine: "sudo apt install uv" });

    expect(result.isError).toBe(true);
    expect(result.text).toContain("- It uses sudo.");
    expect(result.text).toContain("- It runs apt.");
    expect(holds).toEqual([]);
    expect(runs).toEqual([]);
  });

  it("holds the call behind Workstation commands and runs nothing while it waits", async () => {
    const { call, holds, runs } = setup({
      outcome: { kind: "held", waitingOn: "the user" } as HeldCallOutcome,
    });

    const result = await call();

    expect(result.isError).toBe(false);
    expect(result.text).toContain("waits on the user");
    expect(holds[0]?.group).toBe("workstationCommands");
    expect(holds[0]?.request.context).toContain(COMMAND);
    expect(runs).toEqual([]);
  });

  it("passes on a refusal of the Authority row", async () => {
    const { call, runs } = setup({ outcome: { kind: "refused", reason: "Never." } });

    const result = await call();

    expect(result).toMatchObject({ isError: true, text: "Never." });
    expect(runs).toEqual([]);
  });

  it("runs and records an allowed command, and a pass points to the environment check", async () => {
    const { call, runs } = setup({ thread: aThread({ home: { kind: "task", taskId: "task-1" } }) });

    const result = await call();

    expect(result.isError).toBe(false);
    expect(result.text).toContain("passed, exit code 0");
    expect(result.text).toContain("Run run_environment_check for Crypto Bot");
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      projectId: PROJECT,
      commandLine: COMMAND,
      askedBy: { name: "Dwight" },
      taskId: "task-1",
    });
    expect(runs[0]).not.toHaveProperty("approvedBy");
  });

  it("records the user who approved it, and answers a failure as an error", async () => {
    const { call, runs } = setup({
      outcome: {
        kind: "proceed",
        roleKey: "devops",
        allowedBy: { userId: "u1", name: "Ada" },
      } satisfies HeldCallOutcome,
      run: aRun({ outcome: "failed", exitCode: 127, output: "uv: not found\n" }),
    });

    const result = await call();

    expect(runs[0]?.approvedBy).toBe("Ada");
    expect(result.isError).toBe(true);
    expect(result.text).toContain("exit code 127");
    expect(result.text).not.toContain("run_environment_check");
  });

  it("records the Consultant who approved it, by name", async () => {
    const { call, runs } = setup({
      outcome: {
        kind: "proceed",
        roleKey: "devops",
        allowedByConsultant: "cto",
      } satisfies HeldCallOutcome,
    });

    await call();

    expect(runs[0]?.approvedBy).toBe("Michael");
  });

  it("refuses an unknown Project", async () => {
    const { call, runs } = setup();
    expect((await call({ project: "gone" })).isError).toBe(true);
    expect(runs).toEqual([]);
  });
});
