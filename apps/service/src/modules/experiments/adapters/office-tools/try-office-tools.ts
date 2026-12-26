import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import { SessionThreads } from "../../../conversations/index.js";
import { CORE_AREA, OfficeToolRegistry, type OfficeTool } from "../../../engine/index.js";
import { TryMaking } from "../../application/try-making.js";
import { ExperimentRefused } from "../../domain/experiment-refused.js";
import { END_TRIES_TOOL, FINISH_TRY_TOOL } from "../../domain/try-tool-names.js";
import { answered } from "../office-actions/experiment-tool-answers.js";

const FINISH_INPUT = z.object({
  change: z.string().trim().min(1).max(200).describe("What you changed, in one line."),
  reason: z.string().trim().min(1).describe("Why it should improve the score."),
});
const END_INPUT = z.object({
  why: z.string().trim().min(1).describe("Why you have no idea left that is worth a try."),
});

/** The tools the Agent of an Experiment's tries ends its work with (spec §2.21, "A try"). */
@Injectable()
export class TryOfficeTools implements OnModuleInit {
  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly sessions: SessionThreads,
    private readonly making: TryMaking,
  ) {}

  onModuleInit(): void {
    this.registry.register(this.finishTry());
    this.registry.register(this.endTries());
  }

  private finishTry(): OfficeTool<typeof FINISH_INPUT> {
    return {
      name: FINISH_TRY_TOOL,
      area: CORE_AREA,
      description:
        "Finishes the try you are on: The Office scores what you changed in the worktree, and keeps it or undoes it. Then end your turn; how it went comes as your next message.",
      input: FINISH_INPUT,
      run: (words, { sessionId }) =>
        answered(async () => this.making.finishTry(await this.experimentOf(sessionId), words)),
    };
  }

  private endTries(): OfficeTool<typeof END_INPUT> {
    return {
      name: END_TRIES_TOOL,
      area: CORE_AREA,
      description:
        "Ends the Experiment, as you have no idea left. Changes you made since the last finished try are dropped.",
      input: END_INPUT,
      run: ({ why }, { sessionId }) =>
        answered(async () => this.making.endTries(await this.experimentOf(sessionId), why)),
    };
  }

  private async experimentOf(sessionId: string): Promise<string> {
    const experimentId = await this.sessions.experimentInSession(sessionId);
    if (experimentId === undefined) {
      throw new ExperimentRefused(["Only the session of an Experiment's tries does this."]);
    }
    return experimentId;
  }
}
