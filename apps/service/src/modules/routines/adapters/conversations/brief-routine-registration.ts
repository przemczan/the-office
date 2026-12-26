import { Injectable, type OnModuleInit } from "@nestjs/common";
import { BriefRoutineRegistry } from "../../../conversations/index.js";
import {
  RoutineBriefs,
  type LastFinishedRun,
  type RunBrief,
} from "../../application/routine-briefs.js";
import { FINDING_STATE_WORDS, resultWords } from "../routine-words.js";

/** Gives an Agent Stage's Brief its Routine section, by Conversations' own registry. */
@Injectable()
export class BriefRoutineRegistration implements OnModuleInit {
  constructor(
    private readonly registry: BriefRoutineRegistry,
    private readonly briefs: RoutineBriefs,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      forTask: async (taskId) => {
        const brief = await this.briefs.forTask(taskId);
        return brief && briefRoutineOf(brief);
      },
    });
  }
}

function briefRoutineOf({ routine, run: { run }, lastFinished, findings }: RunBrief) {
  return {
    title: routine.title,
    runNumber: run.number,
    dueAt: run.dueAt,
    dueTimes: run.dueTimes,
    byHand: run.ranBy !== undefined,
    lastFinished: lastFinished && lastRunOf(lastFinished),
    findings: findings.map(({ key, task }) => ({
      key,
      title: task.title,
      taskId: task.id,
      state: FINDING_STATE_WORDS[task.state],
    })),
  };
}

function lastRunOf({ read, commit, handoverNote }: LastFinishedRun) {
  const { run, task } = read;
  return {
    number: run.number,
    endedAt: task?.endedAt ?? run.dueAt,
    lookFrom: task?.startedAt ?? run.dueAt,
    result: resultWords(read),
    commit,
    handoverNote,
  };
}
