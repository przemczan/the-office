import { Injectable, type OnModuleInit } from "@nestjs/common";
import {
  CHANGE_ROUTINE_ACTION,
  CREATE_ROUTINE_ACTION,
  REMOVE_ROUTINE_ACTION,
  ROUTINES_OFFICE_ACTIONS,
  RUN_ROUTINE_NOW_ACTION,
  SWITCH_ROUTINE_ACTION,
  routineScheduleWords,
  type OfficeAction,
  type RoutineFields as RoutineFieldsInput,
} from "@the-office/contracts";
import type { z } from "zod";
import {
  officeActionDraft,
  officeActionTool,
  OfficeToolRegistry,
  type OfficeTool,
  type OfficeToolDraft,
  type OfficeToolUser,
} from "../../../engine/index.js";
import { ProjectNotFound, SessionPeople, type SettingChangedBy } from "../../../projects/index.js";
import { RoutineRuns } from "../../application/routine-runs.js";
import { Routines, type RoutineChangeAsker, type RoutineRead } from "../../application/routines.js";
import { RoutineNotFound } from "../../domain/routine-not-found.js";
import { RoutineRefused } from "../../domain/routine-refused.js";
import type { RoutineRunRead, RunNowBy } from "../../domain/routine-run.js";
import { onOffWords, PUBLISHING_WORDS, runStartWords, usageCapWords } from "../routine-words.js";
import { fieldsOf, type Routine, type RoutineFields } from "../../domain/routine.js";
import { RoutineProjects } from "../../ports/routine-projects.js";
import { routineResponse, routineRunResponse } from "../http/routine-responses.js";
import { answered, isRoutinesRefusal } from "./routine-tool-answers.js";

const PUBLISHING_SETTINGS_GROUP = "publishingSettings";

/**
 * One of Routines' Office actions as Routines carries it out: `handle` for the user's request, an
 * Agent's call and an applied Proposal alike, its result answered to the web by `response` and
 * worded to the Agent by `words`; `draft` says what a call changes now, and `check` throws what it
 * would be refused for, saving nothing.
 */
interface RoutineActionHandler<Action extends OfficeAction, Result> {
  readonly action: Action;
  handle(input: z.output<Action["input"]>, asker: RoutineChangeAsker): Promise<Result>;
  response(result: Result): z.input<Action["answer"]>;
  words(result: Result): string;
  draft(input: z.output<Action["input"]>): Promise<OfficeToolDraft>;
  check(input: z.output<Action["input"]>): Promise<void>;
  /** Whether the call makes a Routine publish on its own, which Publishing settings rules too. */
  letsItPublish?(input: z.output<Action["input"]>): Promise<boolean>;
}

/** A handler with its action's types left behind, as the routes and tools look it up by name. */
type AnyHandler = RoutineActionHandler<OfficeAction, unknown>;

function handler<Action extends OfficeAction, Result>(
  each: RoutineActionHandler<Action, Result>,
): AnyHandler {
  return each as unknown as AnyHandler;
}

/**
 * Routines' Office actions (the Office action convention): the one handler of each action declared
 * in ROUTINES_OFFICE_ACTIONS, which its route (`RoutineOfficeActionsController`) and its Office
 * tool, registered here, both call. Throws at start for a declared action with no handler.
 */
@Injectable()
export class RoutineOfficeActions implements OnModuleInit {
  private readonly handlers: ReadonlyMap<string, AnyHandler>;

  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly routines: Routines,
    private readonly runs: RoutineRuns,
    private readonly projects: RoutineProjects,
    private readonly sessionPeople: SessionPeople,
  ) {
    this.handlers = new Map(
      [
        this.createRoutine(),
        this.changeRoutine(),
        this.switchRoutine(),
        this.removeRoutine(),
        this.runRoutineNow(),
      ].map((each) => [each.action.name, each]),
    );
    const unhandled = ROUTINES_OFFICE_ACTIONS.filter(({ name }) => !this.handlers.has(name));
    if (unhandled.length > 0) {
      throw new Error(`No handler carries out ${unhandled.map(({ name }) => name).join(", ")}.`);
    }
  }

  onModuleInit(): void {
    for (const each of this.handlers.values()) this.registry.register(this.toolOf(each));
  }

  /** The route's answer to the action, carried out for the signed-in user. */
  async answer(action: OfficeAction, input: unknown, user: OfficeToolUser): Promise<unknown> {
    const each = this.handlers.get(action.name);
    if (!each) throw new Error(`Routines carries out no Office action ${action.name}.`);
    return each.response(
      await each.handle(input as never, { by: { kind: "user", user }, byAgent: false }),
    );
  }

  private toolOf(each: AnyHandler): OfficeTool {
    const { letsItPublish } = each;
    const tool = officeActionTool(
      each.action,
      (input, { sessionId, allowedBy }) =>
        answered(async () => {
          const by = await this.personInSession(sessionId, allowedBy);
          return each.words(await each.handle(input, { by, byAgent: true }));
        }),
      {
        draft: (input) => each.draft(input),
        applyFor: (input, { user, proposalId }) =>
          answered(async () => {
            const by: SettingChangedBy =
              proposalId === undefined
                ? { kind: "user", user }
                : { kind: "proposal", proposalId, user };
            return each.words(await each.handle(input, { by, byAgent: true }));
          }),
        ...(letsItPublish && {
          groupsOf: async (input) =>
            (await letsItPublish(input)) ? [PUBLISHING_SETTINGS_GROUP] : [],
        }),
      },
    );
    if (!tool.authority) return tool;
    return {
      ...tool,
      authority: {
        ...tool.authority,
        check: async (input) => {
          try {
            await each.check(each.action.input.parse(input));
            return undefined;
          } catch (error) {
            if (isRoutinesRefusal(error)) return error.message;
            throw error;
          }
        },
      },
    };
  }

  /** The session's person, with the users behind the call; refused when nobody keeps the session. */
  private async personInSession(
    sessionId: string,
    allowedBy: OfficeToolUser | undefined,
  ): Promise<SettingChangedBy> {
    const roleKey = await this.sessionPeople.personInSession(sessionId);
    if (roleKey === undefined) {
      throw new RoutineRefused(["The Office doesn't know whose session this is."]);
    }
    const [card, taskId, askedBy] = await Promise.all([
      this.sessionPeople.cardInSession(sessionId),
      this.sessionPeople.taskInSession(sessionId),
      this.sessionPeople.askedByInSession(sessionId),
    ]);
    return {
      kind: "person",
      roleKey,
      name: card?.name ?? roleKey,
      title: card?.title ?? roleKey,
      ...(taskId !== undefined && { taskId }),
      ...(askedBy && { askedBy: { userId: askedBy.userId, name: askedBy.name } }),
      ...(allowedBy && { allowedBy: { userId: allowedBy.userId, name: allowedBy.name } }),
    };
  }

  private createRoutine(): AnyHandler {
    return handler({
      action: CREATE_ROUTINE_ACTION,
      handle: ({ projectId, title, ...given }, asker) =>
        this.routines.add(projectId, { ...givenFields(given), title }, asker),
      response: routineResponse,
      words: ({ routine }: RoutineRead) =>
        `Added the Routine ${routine.title} (id ${routine.id}), Off and Not confirmed: the user confirms its Plan, Definition of Done and Pipeline on its page.`,
      draft: async (input) => {
        const project = await this.projects.find(input.projectId);
        if (!project) throw new ProjectNotFound(input.projectId);
        return officeActionDraft(CREATE_ROUTINE_ACTION, worded(input), {
          title: project.name,
          decidedBy: {},
          values: {},
        });
      },
      check: ({ projectId, title, ...given }) =>
        this.routines.checkAdd(projectId, { ...givenFields(given), title }),
      letsItPublish: ({ publishing }) => Promise.resolve(publishing === "on-its-own"),
    });
  }

  private changeRoutine(): AnyHandler {
    return handler({
      action: CHANGE_ROUTINE_ACTION,
      handle: ({ routineId, ...given }, asker) =>
        this.routines.change(routineId, givenFields(given), asker),
      response: routineResponse,
      words: ({ routine }: RoutineRead) =>
        routine.confirmation
          ? `Nothing changed: the Routine ${routine.title} is as it was.`
          : `Changed the Routine ${routine.title}. It is Off and Not confirmed until the user confirms it on its page.`,
      draft: async (input) => {
        const routine = await this.routines.find(input.routineId);
        return officeActionDraft(CHANGE_ROUTINE_ACTION, worded(input), {
          title: routine.title,
          decidedBy: stateOf(routine),
          values: { ...worded(fieldsOf(routine)) },
        });
      },
      check: ({ routineId, ...given }) => this.routines.checkChange(routineId, givenFields(given)),
      letsItPublish: async ({ routineId, publishing }) => {
        if (publishing !== "on-its-own") return false;
        try {
          return (await this.routines.find(routineId)).publishing !== publishing;
        } catch (error) {
          // `check` refuses the call in words.
          if (error instanceof RoutineNotFound) return false;
          throw error;
        }
      },
    });
  }

  private switchRoutine(): AnyHandler {
    return handler({
      action: SWITCH_ROUTINE_ACTION,
      handle: ({ routineId, on }, asker) => this.routines.switch(routineId, on, asker),
      response: routineResponse,
      words: ({ routine }: RoutineRead) =>
        `The Routine ${routine.title} is ${onOffWords(routine.onSince !== undefined)}.`,
      draft: async (input) => {
        const routine = await this.routines.find(input.routineId);
        const { confirmed, on } = stateOf(routine);
        return officeActionDraft(
          SWITCH_ROUTINE_ACTION,
          { ...input, on: onOffWords(input.on) } as never,
          { title: routine.title, decidedBy: { confirmed }, values: { on: onOffWords(on) } },
        );
      },
      check: ({ routineId, on }) => this.routines.checkSwitch(routineId, on),
    });
  }

  private removeRoutine(): AnyHandler {
    return handler({
      action: REMOVE_ROUTINE_ACTION,
      handle: ({ routineId }, asker) => this.routines.remove(routineId, asker),
      response: () => undefined,
      words: () => "Removed the Routine with its list of runs.",
      draft: async (input) => {
        const routine = await this.routines.find(input.routineId);
        return officeActionDraft(REMOVE_ROUTINE_ACTION, input, {
          title: routine.title,
          decidedBy: stateOf(routine),
          values: {},
        });
      },
      check: async ({ routineId }) => {
        await this.routines.find(routineId);
      },
    });
  }

  private runRoutineNow(): AnyHandler {
    return handler({
      action: RUN_ROUTINE_NOW_ACTION,
      handle: ({ routineId }, { by }) => this.runs.runNow(routineId, ranBy(by)),
      response: routineRunResponse,
      words: (read: RoutineRunRead) => runStartWords(read),
      draft: async (input) => {
        const routine = await this.routines.find(input.routineId);
        return officeActionDraft(RUN_ROUTINE_NOW_ACTION, input, {
          title: routine.title,
          decidedBy: { confirmed: stateOf(routine).confirmed },
          values: {},
        });
      },
      check: ({ routineId }) => this.runs.checkRunNow(routineId),
    });
  }
}

/** Who a run by hand names: an Agent by itself, a Proposal by the user who applied it. */
function ranBy(by: SettingChangedBy): RunNowBy {
  if (by.kind === "person") return { kind: "person", roleKey: by.roleKey, name: by.name };
  // Only a change kept before changes named their user has none.
  if (!by.user) throw new Error("A run by hand names its user.");
  return { kind: "user", user: by.user };
}

/** What a call is decided by besides the fields it writes. */
function stateOf({ confirmation, onSince }: Routine): { confirmed: boolean; on: boolean } {
  return { confirmed: confirmation !== undefined, on: onSince !== undefined };
}

/** The fields the call gives, those left out left out. */
function givenFields(given: {
  readonly [Field in keyof RoutineFieldsInput]?: RoutineFieldsInput[Field] | undefined;
}): Partial<RoutineFields> {
  return Object.fromEntries(
    Object.entries(given).filter(([, value]) => value !== undefined),
  ) as Partial<RoutineFields>;
}

/** The fields given as a card reads them: a schedule, a cap and a choice in words. */
function worded<Fields extends { readonly [Field in keyof RoutineFields]?: unknown }>(
  fields: Fields,
): Fields {
  const { schedule, usageCap, publishing, autoMode } = fields as Partial<RoutineFields>;
  return {
    ...fields,
    ...(schedule && { schedule: routineScheduleWords(schedule) }),
    ...(usageCap && { usageCap: usageCapWords(usageCap) }),
    ...(publishing && { publishing: PUBLISHING_WORDS[publishing] }),
    ...(autoMode !== undefined && { autoMode: onOffWords(autoMode) }),
  };
}
