import { randomUUID } from "node:crypto";
import { Injectable, Logger } from "@nestjs/common";
import type { SetUpBy } from "../domain/experiment.js";
import type { Try } from "../domain/experiment-try.js";
import { TryNotFound } from "../domain/try-not-found.js";
import {
  keptBefore,
  refuseSecondTask,
  taskWords,
  tryToTake,
  type TaskOfTry,
  type TaskWords,
  type TryToTake,
} from "../domain/try-task.js";
import { ExperimentCheckouts, type FitOnBase } from "../ports/experiment-checkouts.js";
import { ExperimentTasks } from "../ports/experiment-tasks.js";
import { ExperimentLocks } from "./experiment-locks.js";
import { ExperimentMoves } from "./experiment-moves.js";
import { Experiments, type ExperimentRead } from "./experiments.js";

/** What the window Make a Task fills in and warns of. */
export interface TryTaskDraft extends TaskWords, FitOnBase {
  /** Null for a try kept. */
  readonly whyUndone: string | null;
  /** How many tries kept before it its change holds too. */
  readonly keptBefore: number;
}

/** A try with a score, in its Experiment. */
interface TakenTry {
  readonly read: ExperimentRead;
  readonly take: TryToTake;
}

/** Making a Task from a try, its branch starting with the try's change (spec 2.21). */
@Injectable()
export class TryTasks {
  private readonly logger = new Logger(TryTasks.name);

  constructor(
    private readonly experiments: Experiments,
    private readonly tasks: ExperimentTasks,
    private readonly checkouts: ExperimentCheckouts,
    private readonly moves: ExperimentMoves,
    private readonly locks: ExperimentLocks,
  ) {}

  /** Throws what `make` would refuse. */
  async draft(id: string, number: number): Promise<TryTaskDraft> {
    const { read, take } = await this.check(id, number);
    const fit = await this.checkouts.fitOnBase(read.experiment, take);
    const { made } = take;
    return {
      ...taskWords(read.experiment, take, read),
      ...fit,
      whyUndone: made.result === "undone" ? (made.why ?? "") : null,
      keptBefore: keptBefore(made, read.tries).length,
    };
  }

  /** The Task, in Backlog of the Experiment's Project; a word not given is the one filled in. */
  make(
    id: string,
    number: number,
    given: { readonly title?: string | undefined; readonly description?: string | undefined },
    by: SetUpBy,
  ): Promise<TaskOfTry> {
    return this.locks.run(id, async () => {
      const { read, take } = await this.check(id, number);
      const { experiment } = read;
      const filledIn = taskWords(experiment, take, read);
      const title = given.title ?? filledIn.title;
      const taskId = randomUUID();
      // Kept first, so that no Task is ever there without the change its branch starts with.
      await this.checkouts.keepAsStartingChange(experiment, take, {
        taskId,
        message: `${title}\n\nTry ${number} of the Experiment "${experiment.title}".`,
      });
      const task = await this.tasks
        .make({
          id: taskId,
          projectId: experiment.projectId,
          title,
          description: given.description ?? filledIn.description,
          experiment,
          number,
          by,
        })
        .catch(async (error: unknown) => {
          await this.dropStartingChange(read, taskId);
          throw error;
        });
      await this.moves.changed(experiment);
      return task;
    });
  }

  /** Throws what `make` would refuse, making nothing. */
  async check(id: string, number: number): Promise<TakenTry> {
    const read = await this.experiments.read(id);
    const made = tryAmong(read.tries, number);
    const take = tryToTake(made, read.start);
    refuseSecondTask(made, await this.tasks.of(id));
    return { read, take };
  }

  private async dropStartingChange({ experiment }: ExperimentRead, taskId: string): Promise<void> {
    await this.checkouts.dropStartingChange(experiment, taskId).catch((error: unknown) => {
      this.logger.error(`The change kept for the Task ${taskId}, never made, stayed.`, error);
    });
  }
}

function tryAmong(tries: readonly Try[], number: number): Try {
  const made = tries.find((each) => each.number === number);
  if (!made) throw new TryNotFound(number);
  return made;
}
