import { Injectable } from "@nestjs/common";
import { countedTokens } from "@the-office/contracts";
import { Schedule } from "../../../../platform/schedule/schedule.js";
import {
  ContextPolicySettingsService,
  ExperimentThreadRemoval,
  READING_OFFICE_TOOLS,
  StageThreads,
  type StageThread,
  type StageTurn,
} from "../../../conversations/index.js";
import { ExperimentWorktrees } from "../../../projects/index.js";
import { END_TRIES_TOOL, FINISH_TRY_TOOL } from "../../domain/try-tool-names.js";
import {
  ExperimentAgents,
  type AgentAtWork,
  type AgentRequest,
  type AgentTurn,
} from "../../ports/experiment-agents.js";

/** It edits the files that may change, with no shell to write another way (spec 2.21). */
const PROFILE = {
  edit: true,
  run: { kind: "read-only-git" },
  web: true,
  mcpTools: {},
} as const;

/** Conversations' sessions in the Experiment's own Thread, in the Experiment's worktree. */
@Injectable()
export class StageThreadsExperimentAgents extends ExperimentAgents {
  constructor(
    private readonly stageThreads: StageThreads,
    private readonly removal: ExperimentThreadRemoval,
    private readonly contextPolicy: ContextPolicySettingsService,
    private readonly worktrees: ExperimentWorktrees,
    private readonly clock: Schedule,
  ) {
    super();
  }

  async open(request: AgentRequest): Promise<AgentAtWork> {
    const { experiment, onTurnTokens } = request;
    const since = this.clock.now();
    const { soft, hard } = await this.contextPolicy.stageContextLimits();
    const place = await this.worktrees.sessionPlaceOf(experiment);
    const thread = await this.stageThreads.openForExperiment({
      ...place,
      experimentId: experiment.id,
      title: experiment.title,
      projectId: experiment.projectId,
      roleKey: request.roleKey,
      engineId: experiment.engineId ?? undefined,
      threadId: request.threadId,
      fresh: request.fresh,
      record: request.record,
      work: request.work,
      session: {
        instructions: request.instructions,
        profile: PROFILE,
        officeTools: [...READING_OFFICE_TOOLS, FINISH_TRY_TOOL, END_TRIES_TOOL],
        editRefusal: request.editRefusal,
      },
      hardContextLimit: hard,
      hardLimitMessage: request.hardLimitMessage,
      onTurnTokens: (soFar) => onTurnTokens(countedTokens(soFar)),
    });
    return this.atWork(thread, soft, since);
  }

  removeThread(experimentId: string): Promise<void> {
    return this.removal.removeOf(experimentId);
  }

  private atWork(thread: StageThread, softLimit: number, since: Date): AgentAtWork {
    return {
      threadId: thread.threadId,
      nextTurn: async () => turnOf(await thread.nextTurn()),
      send: async (text, why) => turnOf(await thread.send(text, why)),
      interrupt: () => thread.interrupt(),
      isPastSoftLimit: () => thread.contextTokens() > softLimit,
      isPastHardLimit: () => thread.contextLimitPassed() === "hard",
      restart: async (asked) => {
        await thread.restart(asked, undefined);
      },
      lastWords: () => this.stageThreads.lastWordsIn(thread.threadId, since),
      end: () => thread.end({ handoverNote: undefined, closing: undefined }),
    };
  }
}

function turnOf({ tokens, problem, usedUpWindow }: StageTurn): AgentTurn {
  return { tokens: countedTokens(tokens), problem, usedUpWindow };
}
