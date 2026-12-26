import type { TokenTotals } from "@the-office/contracts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ManualSchedule } from "../../../../platform/schedule/schedule.fixtures.js";
import type {
  ContextPolicySettingsService,
  ExperimentThreadRemoval,
  StageThread,
  StageThreads,
  StageTurn,
} from "../../../conversations/index.js";
import type { ExperimentWorktrees } from "../../../projects/index.js";
import type { Experiment } from "../../domain/experiment.js";
import type { AgentRequest } from "../../ports/experiment-agents.js";
import { StageThreadsExperimentAgents } from "./stage-threads-experiment-agents.js";

const NOW = new Date("2026-12-26T10:00:00Z");

function tokens(totals: Partial<TokenTotals> = {}): TokenTotals {
  return { input: 0, output: 0, cacheCreation: 0, cacheRead: 0, ...totals };
}

function turn(fields: Partial<StageTurn> = {}): StageTurn {
  return {
    output: undefined,
    problem: undefined,
    tokens: tokens(),
    context: undefined,
    ...fields,
  };
}

const thread = {
  threadId: "thread-1",
  nextTurn: vi.fn<StageThread["nextTurn"]>(() => Promise.resolve(turn())),
  send: vi.fn<StageThread["send"]>(() => Promise.resolve(turn())),
  interrupt: vi.fn<StageThread["interrupt"]>(() => Promise.resolve()),
  contextTokens: vi.fn<StageThread["contextTokens"]>(() => 0),
  contextLimitPassed: vi.fn<StageThread["contextLimitPassed"]>(),
  restart: vi.fn<StageThread["restart"]>(() => Promise.resolve("")),
  end: vi.fn<StageThread["end"]>(() => Promise.resolve()),
};
const stageThreads = {
  openForExperiment: vi.fn<StageThreads["openForExperiment"]>(() =>
    Promise.resolve(thread as unknown as StageThread),
  ),
  lastWordsIn: vi.fn<StageThreads["lastWordsIn"]>(() => Promise.resolve("Done.")),
};
const removal = { removeOf: vi.fn<ExperimentThreadRemoval["removeOf"]>(() => Promise.resolve()) };

const agents = new StageThreadsExperimentAgents(
  stageThreads as unknown as StageThreads,
  removal as unknown as ExperimentThreadRemoval,
  {
    stageContextLimits: () => Promise.resolve({ soft: 100, hard: 200 }),
  } as unknown as ContextPolicySettingsService,
  {
    sessionPlaceOf: () => Promise.resolve({ folder: "/worktree", projectName: "App" }),
  } as unknown as ExperimentWorktrees,
  Object.assign(new ManualSchedule(), { now: () => NOW }),
);

const request: AgentRequest = {
  experiment: {
    id: "experiment-1",
    title: "Faster unit tests",
    projectId: "app",
    engineId: null,
  } as Experiment,
  roleKey: "developer",
  threadId: undefined,
  fresh: true,
  instructions: "Make one change.",
  record: "The record.",
  work: "Begin.",
  hardLimitMessage: "Note where you are.",
  editRefusal: () => "No.",
  onTurnTokens: vi.fn<AgentRequest["onTurnTokens"]>(),
};

beforeEach(() => vi.clearAllMocks());

const opened = () => {
  const [asked] = stageThreads.openForExperiment.mock.calls[0] ?? [];
  if (!asked) throw new Error("No session was opened.");
  return asked;
};

describe("an Experiment's Agent in Conversations", () => {
  it("opens a session in the Experiment's worktree and Thread with what was asked", async () => {
    const agent = await agents.open(request);
    expect(agent.threadId).toBe("thread-1");
    expect(opened()).toMatchObject({
      folder: "/worktree",
      experimentId: "experiment-1",
      title: "Faster unit tests",
      roleKey: "developer",
      engineId: undefined,
      fresh: true,
      record: "The record.",
      work: "Begin.",
      hardContextLimit: 200,
      hardLimitMessage: "Note where you are.",
      session: {
        instructions: "Make one change.",
        profile: { edit: true, run: { kind: "read-only-git" } },
        editRefusal: request.editRefusal,
      },
    });
    expect(opened().session.officeTools).toEqual(
      expect.arrayContaining(["finish_try", "end_tries", "read_experiment"]),
    );
  });

  it("counts tokens without cache reads, as a turn grows and as it ends", async () => {
    const spent = tokens({ input: 1, output: 2, cacheCreation: 4, cacheRead: 1000 });
    thread.nextTurn.mockResolvedValueOnce(turn({ tokens: spent }));
    const agent = await agents.open(request);
    opened().onTurnTokens?.(spent);
    expect(request.onTurnTokens).toHaveBeenCalledWith(7);
    expect(await agent.nextTurn()).toMatchObject({ tokens: 7, problem: undefined });
  });

  it("tells a failed turn as a problem, and a used-up window as one", async () => {
    const usedUpWindow = { window: "five-hour", resetsAt: NOW };
    thread.nextTurn.mockResolvedValueOnce(turn({ problem: "Refused." }));
    thread.send.mockResolvedValueOnce(turn({ problem: "Refused.", usedUpWindow }));
    const agent = await agents.open(request);
    expect(await agent.nextTurn()).toMatchObject({ problem: "Refused." });
    expect(await agent.send("Go on.", "Why.")).toMatchObject({ usedUpWindow });
    expect(thread.send).toHaveBeenCalledWith("Go on.", "Why.");
  });

  it("is past the Soft limit by its context, past the Hard one as the Thread says", async () => {
    const agent = await agents.open(request);
    thread.contextTokens.mockReturnValueOnce(100).mockReturnValueOnce(101);
    expect([agent.isPastSoftLimit(), agent.isPastSoftLimit()]).toEqual([false, true]);
    thread.contextLimitPassed.mockReturnValueOnce("soft").mockReturnValueOnce("hard");
    expect([agent.isPastHardLimit(), agent.isPastHardLimit()]).toEqual([false, true]);
  });

  it("restarts, ends and reads its last words since its work began", async () => {
    const agent = await agents.open(request);
    await agent.restart({ record: "The record.", work: "Go on." });
    expect(thread.restart).toHaveBeenCalledWith(
      { record: "The record.", work: "Go on." },
      undefined,
    );
    expect(await agent.lastWords()).toBe("Done.");
    expect(stageThreads.lastWordsIn).toHaveBeenCalledWith("thread-1", NOW);
    await agent.end();
    expect(thread.end).toHaveBeenCalledWith({ handoverNote: undefined, closing: undefined });
  });

  it("removes the Experiment's Thread", async () => {
    await agents.removeThread("experiment-1");
    expect(removal.removeOf).toHaveBeenCalledWith("experiment-1");
  });
});
