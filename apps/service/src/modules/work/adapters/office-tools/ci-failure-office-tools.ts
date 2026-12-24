import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import { CORE_AREA, OfficeToolRegistry } from "../../../engine/index.js";
import { TaskService } from "../../application/task-service.js";
import { isBeforeItsStart } from "../../domain/planning.js";
import type { NotTheCodes } from "../../domain/task-ci-failure.js";
import { SessionPeople } from "../../ports/session-people.js";
import { SessionTasks } from "../../ports/session-tasks.js";
import { TaskCiFailures } from "../../ports/task-ci-failures.js";
import { answered, personInSession, WorkToolRefused } from "./work-tool-answers.js";

export const REPORT_CI_FAILURE_NOT_THE_CODES = "report_ci_failure_not_the_codes";

/** Each part's most characters, so both fit in a Drop reason with the words around them. */
const MOST_OF_A_PART = 225;

/**
 * The one outcome besides a Plan of a failed CI run's Task (spec §2.1.1): its Planner reports that
 * the failure isn't the code's, which Drops that Task alone. It is offered only in such a Task's
 * planning Thread before the Task starts, so it gives no wider right to Drop.
 */
@Injectable()
export class CiFailureOfficeTools implements OnModuleInit {
  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly tasks: TaskService,
    private readonly ciFailures: TaskCiFailures,
    private readonly sessionTasks: SessionTasks,
    private readonly sessionPeople: SessionPeople,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      name: REPORT_CI_FAILURE_NOT_THE_CODES,
      area: CORE_AREA,
      description:
        "Reports that the failed CI run this Task was opened for isn't the code's, such as a broken runner, the network or an expired secret: the Task is Dropped with the reason, the CI run shows it, and the user gets a Notification saying what they have to do. Call it only on clear evidence in the log; when unsure, keep the Task open and ask. The Office re-runs nothing. Refused once the Task has started or ended.",
      input: z.object({
        reason: z
          .string()
          .trim()
          .min(1)
          .max(MOST_OF_A_PART)
          .describe("What failed and how the log shows it, in a sentence; never a secret's value."),
        whatToDo: z
          .string()
          .trim()
          .min(1)
          .max(MOST_OF_A_PART)
          .describe(
            "What the user has to do, such as which secret to renew and where, then re-run the CI run.",
          ),
      }),
      run: ({ reason, whatToDo }, { sessionId }) =>
        answered(() =>
          this.report(sessionId, { reason: asSentence(reason), toDo: asSentence(whatToDo) }),
        ),
    });
  }

  private async report(sessionId: string, why: NotTheCodes): Promise<string> {
    const taskId = await this.sessionTasks.taskInSession(sessionId);
    if (taskId === undefined || (await this.ciFailures.ofTask(taskId)) === undefined) {
      throw new WorkToolRefused(
        "This tool works only in the planning Thread of a Task a failed CI run opened.",
      );
    }
    const task = await this.tasks.read(taskId);
    if (!isBeforeItsStart(task)) {
      throw new WorkToolRefused(`"${task.title}" has started or ended, so it isn't Dropped here.`);
    }
    await this.tasks.drop(taskId, await personInSession(this.sessionPeople, sessionId), {
      kind: "other",
      text: notTheCodesDropReason(why),
    });
    await this.ciFailures.reportNotTheCodes(taskId, why);
    return `"${task.title}" is Dropped, and the user is told what to do. End your turn.`;
  }
}

/** Ended as a sentence, as each part is shown with words after it. */
function asSentence(words: string): string {
  return /[.!?…]["'”’)`]*$/.test(words) ? words : `${words}.`;
}

function notTheCodesDropReason({ reason, toDo }: NotTheCodes): string {
  return `Not the code's: ${reason} What you have to do: ${toDo}`;
}
