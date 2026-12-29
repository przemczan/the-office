import { Injectable } from "@nestjs/common";
import { RoleCards } from "../../people/index.js";
import { decisionSummary, isTheOfficesOwn, type Decision } from "../domain/decision.js";
import type { Thread } from "../domain/thread.js";
import { ThreadRepository } from "../ports/thread-repository.js";

/** A Decision a Task's Stages waited on, with whom it waited on in turn. */
export interface DecisionTimes {
  readonly id: string;
  readonly threadId: string;
  readonly question: string;
  readonly waits: readonly {
    /** Undefined for the user; its Thread undefined when the Consultation didn't open one. */
    readonly consultant:
      { readonly name: string; readonly threadId: string | undefined } | undefined;
    readonly from: Date;
    /** Undefined while it waits on them. */
    readonly to: Date | undefined;
  }[];
}

/** When the Decisions a Task's Stages wait on were asked and answered, for its Timeline (§2.1.8). */
@Injectable()
export class TaskDecisionTimes {
  constructor(
    private readonly threads: ThreadRepository,
    private readonly roleCards: RoleCards,
  ) {}

  /**
   * The first asked first: those of a Stage Thread or The Office's own, and those a Consultant asked
   * while one of them waited on the Consultation. A person's own Thread holds no Stage up.
   */
  async timesOn(taskId: string): Promise<readonly DecisionTimes[]> {
    const [asked, threads] = await Promise.all([
      this.threads.decisionsOn(taskId),
      this.threads.listIn({ kind: "task", taskId }),
    ]);
    const waitedOn = decisionsStagesWaitOn(asked, threads);
    const names = await this.namesOf(waitedOn.flatMap(consultantsOf));
    return waitedOn.map((decision) => timesOf(decision, threads, names));
  }

  private async namesOf(roleKeys: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const named = await Promise.all(
      [...new Set(roleKeys)].map(async (key) => [key, await this.nameOf(key)] as const),
    );
    return new Map(named);
  }

  private async nameOf(roleKey: string): Promise<string> {
    const role = await this.roleCards.find(roleKey);
    return (
      role?.card.name ??
      (await this.roleCards.findLetGo(roleKey))?.name ??
      this.roleCards.roleTitle(roleKey)
    );
  }
}

function decisionsStagesWaitOn(
  asked: readonly Decision[],
  threads: readonly Thread[],
): readonly Decision[] {
  const consultedOn = new Map(
    threads.flatMap(({ id, consultation }) =>
      consultation ? [[id, consultation.decisionId]] : [],
    ),
  );
  const waitedOn = new Set<string>();
  // In the order asked, so a Consultation's Decision comes after the one it is about.
  return asked.filter((decision) => {
    const about = consultedOn.get(decision.threadId);
    const waits =
      decision.inStageThread ||
      isTheOfficesOwn(decision) ||
      (about !== undefined && waitedOn.has(about));
    if (waits) waitedOn.add(decision.id);
    return waits;
  });
}

function consultantsOf({ passedOn, putTo }: Decision): string[] {
  return [...passedOn.map(({ roleKey }) => roleKey), ...(putTo === undefined ? [] : [putTo])];
}

function timesOf(
  decision: Decision,
  threads: readonly Thread[],
  names: ReadonlyMap<string, string>,
): DecisionTimes {
  const { id, threadId, askedAt, passedOn, putTo, answer, closedAt } = decision;
  const consultant = (roleKey: string): DecisionTimes["waits"][number]["consultant"] => ({
    name: names.get(roleKey) ?? roleKey,
    threadId: threads.find(
      (thread) => thread.consultation?.decisionId === id && thread.roleKey === roleKey,
    )?.id,
  });
  const passed = passedOn.map(({ roleKey, passedOnAt }, index) => ({
    consultant: consultant(roleKey),
    from: passedOn[index - 1]?.passedOnAt ?? askedAt,
    to: passedOnAt,
  }));
  return {
    id,
    threadId,
    question: decisionSummary(decision),
    waits: [
      ...passed,
      {
        consultant: putTo === undefined ? undefined : consultant(putTo),
        from: passedOn.at(-1)?.passedOnAt ?? askedAt,
        to: answer?.answeredAt ?? closedAt,
      },
    ],
  };
}
