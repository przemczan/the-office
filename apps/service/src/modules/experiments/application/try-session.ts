import type { Logger } from "@nestjs/common";
import type { AgentAtWork, AgentTurn, ExperimentAgents } from "../ports/experiment-agents.js";
import type { ExperimentRepository } from "../ports/experiment-repository.js";
import type { TryTexts } from "./try-briefs.js";
import type { TryingExperiment } from "./try-scoring.js";

/** What a session is opened with. */
interface Opening {
  readonly fresh: boolean;
  readonly work: string;
}

/** The Agent's sessions while it works on one try, one after another, and what its turns spent. */
export class TrySession {
  outOfTime = false;
  private agent: AgentAtWork | undefined;
  private turn: Promise<AgentTurn> | undefined;
  private spent: number;
  private threadId: string | undefined;
  private interruptedForBudget = false;
  private isCutOff = false;
  /** What a session that couldn't be opened was to begin with, which the next one still must. */
  private unopened: Opening | undefined;

  constructor(
    private readonly agents: ExperimentAgents,
    private readonly repository: ExperimentRepository,
    private readonly logger: Logger,
    private readonly of: {
      readonly trying: TryingExperiment;
      readonly texts: TryTexts;
      readonly editRefusal: (path: string) => string | undefined;
    },
  ) {
    const { progress } = of.trying;
    this.spent = progress.tokensSpent;
    this.threadId = progress.threadId ?? undefined;
  }

  /** Begins a session; one that can't be opened counts as a turn that failed. */
  async open(opening: Opening): Promise<void> {
    const { fresh, work } = opening;
    const { trying, texts, editRefusal } = this.of;
    const { experiment } = trying;
    try {
      if (experiment.roleKey === null) throw new Error("Nobody makes its tries.");
      this.agent = await this.agents.open({
        experiment,
        roleKey: experiment.roleKey,
        threadId: this.threadId,
        fresh,
        instructions: texts.instructions,
        record: texts.record,
        work,
        hardLimitMessage: texts.hardLimit,
        editRefusal,
        onTurnTokens: (soFar) => this.watchBudget(soFar),
      });
    } catch (error) {
      this.couldNotOpen(opening, error);
      return;
    }
    this.unopened = undefined;
    this.threadId = this.agent.threadId;
    this.runs(this.agent.nextTurn());
    await this.repository.saveProgress(experiment.id, {
      threadId: this.threadId,
      sessionFull: false,
    });
  }

  /** Another session in place of one whose turn failed, or that couldn't be opened. */
  async reopen(work: string): Promise<void> {
    await this.end();
    await this.open(this.unopened ?? { fresh: false, work });
  }

  /** How the running turn ended, its tokens counted; one that threw ended with a problem. */
  async turnEnd(): Promise<AgentTurn> {
    if (!this.turn) throw new Error("No turn of the Agent's runs.");
    const turn = await this.turn.catch((error: unknown): AgentTurn => {
      this.logger.warn(`A turn of an Experiment's Agent broke off: ${String(error)}`);
      const problem = error instanceof Error ? error.message : String(error);
      return { tokens: 0, problem, usedUpWindow: undefined };
    });
    this.spent += turn.tokens;
    if (turn.tokens > 0) await this.repository.addTokens(this.of.trying.experiment.id, turn.tokens);
    return turn;
  }

  send(text: string, why: string): void {
    this.runs(
      this.agent?.send(text, why) ?? Promise.reject(new Error("The Agent's session has ended.")),
    );
  }

  /** A fresh session in place of one past the Hard limit, told what the Agent said of its work. */
  async restart(): Promise<void> {
    const { agent } = this;
    if (!agent) return;
    const { texts } = this.of;
    const work = texts.goOn(await agent.lastWords());
    try {
      await agent.restart({ record: texts.record, work });
    } catch (error) {
      // The old session is gone, so nothing says any more that it is past its limit.
      await this.end();
      this.couldNotOpen({ fresh: true, work }, error);
      return;
    }
    this.runs(agent.nextTurn());
  }

  /** Cuts the running turn, and any that begins after it. */
  cutOff(): void {
    this.isCutOff = true;
    this.interrupt();
  }

  private interrupt(): void {
    this.agent?.interrupt().catch((error: unknown) => {
      this.logger.error("A turn of an Experiment's Agent wasn't cut.", error);
    });
  }

  isPastHardLimit(): boolean {
    return this.agent?.isPastHardLimit() ?? false;
  }

  isBudgetSpent(): boolean {
    const { tokens } = this.of.trying.experiment;
    return tokens !== null && this.spent >= tokens;
  }

  async lastWords(): Promise<string | undefined> {
    return this.agent?.lastWords();
  }

  /** Ends the session, remembering whether the next try starts a fresh one. */
  async end(): Promise<void> {
    const { agent } = this;
    this.agent = undefined;
    if (!agent) return;
    if (agent.isPastSoftLimit()) {
      await this.repository.saveProgress(this.of.trying.experiment.id, { sessionFull: true });
    }
    await agent.end();
  }

  /** Counts as a turn that failed. */
  private couldNotOpen(opening: Opening, error: unknown): void {
    this.unopened = opening;
    this.runs(Promise.reject(error instanceof Error ? error : new Error(String(error))));
  }

  /** Keeps the turn for `turnEnd`, which reads its failure too, however much later. */
  private runs(turn: Promise<AgentTurn>): void {
    this.turn = turn;
    turn.catch(() => undefined);
    // Cut off while no turn ran, such as while a session opened.
    if (this.isCutOff) this.interrupt();
  }

  /** Cuts the turn that spends the last of the budget, once, so the Agent is asked to finish. */
  private watchBudget(soFar: number): void {
    const { tokens } = this.of.trying.experiment;
    if (tokens === null || this.interruptedForBudget || this.spent + soFar < tokens) return;
    this.interruptedForBudget = true;
    this.interrupt();
  }
}
