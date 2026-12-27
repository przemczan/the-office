import { createHash } from "node:crypto";
import { Injectable, type OnModuleInit } from "@nestjs/common";
import {
  CHANGE_EXPERIMENT_ACTION,
  COPY_EXPERIMENT_ACTION,
  CREATE_EXPERIMENT_ACTION,
  CREATE_TASK_FROM_TRY_ACTION,
  EXPERIMENTS_OFFICE_ACTIONS,
  NEW_EXPERIMENT_SETUP,
  REMOVE_EXPERIMENT_ACTION,
  START_EXPERIMENT_ACTION,
  STOP_EXPERIMENT_ACTION,
  type OfficeAction,
} from "@the-office/contracts";
import type { z } from "zod";
import {
  officeActionDraft,
  officeActionTool,
  OfficeToolRegistry,
  type OfficeTool,
  type OfficeToolApproval,
  type OfficeToolDraft,
  type OfficeToolUser,
} from "../../../engine/index.js";
import { ProjectNotFound, SessionPeople } from "../../../projects/index.js";
import { RunningExperiments } from "../../application/running-experiments.js";
import { Experiments, type ExperimentRead } from "../../application/experiments.js";
import { TryTasks } from "../../application/try-tasks.js";
import { ExperimentRefused } from "../../domain/experiment-refused.js";
import {
  setupOf,
  type ExperimentSetup,
  type ExperimentState,
  type SetUpBy,
} from "../../domain/experiment.js";
import type { TaskOfTry } from "../../domain/try-task.js";
import { ExperimentProjects } from "../../ports/experiment-projects.js";
import {
  budgetWords,
  cannotStartWords,
  checksWords,
  progressWords,
  usageCapWords,
} from "../experiment-words.js";
import { experimentResponse } from "../http/experiment-responses.js";
import { experimentTryTaskResponse } from "../http/experiment-try-responses.js";
import { answered, isExperimentsRefusal } from "./experiment-tool-answers.js";

/** Who asks: a user's own request, or an Agent's call, a Proposal of it included. */
interface ExperimentAsker {
  readonly by: SetUpBy;
  readonly byAgent: boolean;
}

/**
 * One of Experiments' Office actions as Experiments carries it out: `handle` for the user's request,
 * an Agent's call and an applied Proposal alike; `draft` says what a call changes now, and `check`
 * throws what it would be refused for, saving nothing.
 */
interface ExperimentActionHandler<Action extends OfficeAction, Result> {
  readonly action: Action;
  handle(input: z.output<Action["input"]>, asker: ExperimentAsker): Promise<Result>;
  response(result: Result): z.input<Action["answer"]>;
  words(result: Result): string;
  draft(input: z.output<Action["input"]>): Promise<OfficeToolDraft>;
  check(input: z.output<Action["input"]>): Promise<unknown>;
  /** What the approver of a call sees, when its input alone doesn't say what it does. */
  approvalOf?(input: z.output<Action["input"]>): Promise<OfficeToolApproval>;
}

/** A handler with its action's types left behind, as the routes and tools look it up by name. */
type AnyHandler = ExperimentActionHandler<OfficeAction, unknown>;

function handler<Action extends OfficeAction, Result>(
  each: ExperimentActionHandler<Action, Result>,
): AnyHandler {
  return each as unknown as AnyHandler;
}

/**
 * Experiments' Office actions (the Office action convention): the one handler of each action
 * declared in EXPERIMENTS_OFFICE_ACTIONS, which its route and its Office tool both call. Throws at
 * start for a declared action with no handler.
 */
@Injectable()
export class ExperimentOfficeActions implements OnModuleInit {
  private readonly handlers: ReadonlyMap<string, AnyHandler>;

  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly experiments: Experiments,
    private readonly running: RunningExperiments,
    private readonly tryTasks: TryTasks,
    private readonly projects: ExperimentProjects,
    private readonly sessionPeople: SessionPeople,
  ) {
    this.handlers = new Map(
      [
        this.create(),
        this.change(),
        this.copy(),
        this.remove(),
        this.start(),
        this.stop(),
        this.createTaskFromTry(),
      ].map((each) => [each.action.name, each]),
    );
    const unhandled = EXPERIMENTS_OFFICE_ACTIONS.filter(({ name }) => !this.handlers.has(name));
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
    if (!each) throw new Error(`Experiments carries out no Office action ${action.name}.`);
    return each.response(await each.handle(input as never, { by: byUser(user), byAgent: false }));
  }

  private toolOf(each: AnyHandler): OfficeTool {
    const tool = officeActionTool(
      each.action,
      (input, { sessionId }) =>
        answered(async () => {
          const by = await this.personInSession(sessionId);
          return each.words(await each.handle(input, { by, byAgent: true }));
        }),
      {
        draft: (input) => each.draft(input),
        applyFor: (input, { user }) =>
          answered(async () =>
            each.words(await each.handle(input, { by: byUser(user), byAgent: true })),
          ),
      },
    );
    if (!tool.authority) return tool;
    const { approvalOf } = each;
    return {
      ...tool,
      authority: {
        ...tool.authority,
        check: async (input) => {
          try {
            await each.check(each.action.input.parse(input));
            return undefined;
          } catch (error) {
            if (isExperimentsRefusal(error)) return error.message;
            throw error;
          }
        },
        ...(approvalOf && {
          approvalOf: (input: unknown) => approvalOf(each.action.input.parse(input)),
        }),
      },
    };
  }

  private async personInSession(sessionId: string): Promise<SetUpBy> {
    const roleKey = await this.sessionPeople.personInSession(sessionId);
    if (roleKey === undefined) {
      throw new ExperimentRefused(["The Office doesn't know whose session this is."]);
    }
    const card = await this.sessionPeople.cardInSession(sessionId);
    return { kind: "person", roleKey, name: card?.name ?? roleKey };
  }

  private create(): AnyHandler {
    return handler({
      action: CREATE_EXPERIMENT_ACTION,
      handle: async ({ projectId, title, ...given }, { by }) =>
        this.experiments.add(projectId, await this.newSetup(title, given), by),
      response: experimentResponse,
      words: (read: ExperimentRead) =>
        `Set up the Experiment ${read.experiment.title} (id ${read.experiment.id}), a Draft. ${cannotStartWords(read)}`,
      draft: async (input) => {
        const project = await this.projects.find(input.projectId);
        if (!project) throw new ProjectNotFound(input.projectId);
        return officeActionDraft(CREATE_EXPERIMENT_ACTION, worded(input), {
          title: project.name,
          decidedBy: {},
          values: {},
        });
      },
      check: async ({ projectId, title, ...given }) =>
        this.experiments.checkAdd(projectId, await this.newSetup(title, given)),
    });
  }

  private change(): AnyHandler {
    return handler({
      action: CHANGE_EXPERIMENT_ACTION,
      handle: ({ experimentId, ...given }) =>
        this.experiments.change(experimentId, givenFields(given)),
      response: experimentResponse,
      words: (read: ExperimentRead) =>
        `The Experiment ${read.experiment.title} is set up as asked. ${cannotStartWords(read)}`,
      draft: async (input) => {
        const experiment = await this.experiments.find(input.experimentId);
        return officeActionDraft(CHANGE_EXPERIMENT_ACTION, worded(input), {
          title: experiment.title,
          decidedBy: { state: experiment.state },
          values: { ...worded(setupOf(experiment)) },
        });
      },
      check: ({ experimentId, ...given }) =>
        this.experiments.checkChange(experimentId, givenFields(given)),
    });
  }

  /** An Agent's copy leaves the final check out, and a Proposal's too, as an Agent asked for it. */
  private copy(): AnyHandler {
    return handler({
      action: COPY_EXPERIMENT_ACTION,
      handle: ({ experimentId }, { by, byAgent }) =>
        this.experiments.copy(experimentId, by, { withFinalCheck: !byAgent }),
      response: experimentResponse,
      words: ({ experiment }: ExperimentRead) =>
        `Copied the set-up to a new Draft, ${experiment.title} (id ${experiment.id}). A final check doesn't come with it: only a user's copy takes one.`,
      draft: async (input) => {
        const experiment = await this.experiments.find(input.experimentId);
        return officeActionDraft(COPY_EXPERIMENT_ACTION, input, {
          title: experiment.title,
          decidedBy: {},
          values: { experimentId: experiment.title },
        });
      },
      check: ({ experimentId }) => this.experiments.find(experimentId),
    });
  }

  private remove(): AnyHandler {
    return handler({
      action: REMOVE_EXPERIMENT_ACTION,
      handle: ({ experimentId }, { byAgent }) => this.running.remove(experimentId, { byAgent }),
      response: () => undefined,
      words: () => "Removed the Experiment.",
      draft: async (input) => {
        const experiment = await this.experiments.find(input.experimentId);
        return officeActionDraft(REMOVE_EXPERIMENT_ACTION, input, {
          title: experiment.title,
          decidedBy: { state: experiment.state },
          values: {},
        });
      },
      check: ({ experimentId }) => this.running.checkRemove(experimentId, { byAgent: true }),
    });
  }

  private start(): AnyHandler {
    return handler({
      action: START_EXPERIMENT_ACTION,
      handle: ({ experimentId }) => this.running.start(experimentId),
      response: experimentResponse,
      words: (read: ExperimentRead) =>
        `Started the Experiment ${read.experiment.title}. ${progressWords(read, { ofFinalChecks: true })}. The code as it is is scored first; read_experiment tells how it went.`,
      draft: (input) => this.moveDraft(START_EXPERIMENT_ACTION, input),
      check: ({ experimentId }) => this.running.checkStart(experimentId),
      approvalOf: ({ experimentId }) => this.approvalOfStart(experimentId),
    });
  }

  /** Bound to the set-up, so a Draft changed after an approval is asked about again. */
  private async approvalOfStart(experimentId: string): Promise<OfficeToolApproval> {
    const experiment = await this.experiments.find(experimentId);
    const setup = createHash("sha256")
      .update(JSON.stringify(setupOf(experiment)))
      .digest("hex");
    return {
      usersAlone: false,
      boundTo: `The set-up as it is now, ${setup.slice(0, 16)}`,
      action: "start an Experiment",
      subject: { kind: "experiment", id: experiment.id, title: experiment.title },
      why: "Once started, it makes its tries by itself until its budget is spent.",
      facts: [
        { label: "Score command", value: experiment.scoreCommand ?? "none" },
        { label: "Budget", value: budgetWords(experiment) },
      ],
    };
  }

  private stop(): AnyHandler {
    return handler({
      action: STOP_EXPERIMENT_ACTION,
      handle: ({ experimentId, way }) => this.running.stop(experimentId, way),
      response: experimentResponse,
      words: ({ experiment }: ExperimentRead) =>
        `Stopped the Experiment ${experiment.title}. ${stoppedWords(experiment.state)}`,
      draft: (input) => this.moveDraft(STOP_EXPERIMENT_ACTION, input),
      check: ({ experimentId }) => this.running.checkStop(experimentId),
    });
  }

  private createTaskFromTry(): AnyHandler {
    return handler({
      action: CREATE_TASK_FROM_TRY_ACTION,
      handle: ({ experimentId, number, ...given }, { by }) =>
        this.tryTasks.make(experimentId, number, given, by),
      response: experimentTryTaskResponse,
      words: ({ id, title, number }: TaskOfTry) =>
        `Made the Task ${title} (id ${id}) from try ${number}, in Backlog. Its branch starts with the try's change.`,
      draft: async (input) => {
        const { title } = await this.experiments.find(input.experimentId);
        return officeActionDraft(CREATE_TASK_FROM_TRY_ACTION, input, {
          title,
          decidedBy: {},
          values: {},
        });
      },
      check: ({ experimentId, number }) => this.tryTasks.check(experimentId, number),
    });
  }

  private async moveDraft(
    action: typeof START_EXPERIMENT_ACTION | typeof STOP_EXPERIMENT_ACTION,
    input: { readonly experimentId: string },
  ): Promise<OfficeToolDraft> {
    const { title, state } = await this.experiments.find(input.experimentId);
    return officeActionDraft(action, input, { title, decidedBy: { state }, values: {} });
  }

  private async newSetup(title: string, given: GivenFields): Promise<ExperimentSetup> {
    return {
      ...NEW_EXPERIMENT_SETUP,
      roleKey: given.roleKey === undefined ? await this.experiments.defaultRoleKey() : null,
      ...givenFields(given),
      title,
    };
  }
}

function stoppedWords(state: ExperimentState): string {
  if (state === "draft") return "It had made no try, so it is a Draft again.";
  if (state === "ended") return "It has ended.";
  return "It ends once its running try is finished and scored.";
}

type GivenFields = {
  readonly [Field in keyof ExperimentSetup]?: ExperimentSetup[Field] | undefined;
};

function byUser({ userId, name }: OfficeToolUser): SetUpBy {
  return { kind: "user", userId, name };
}

/** The fields the call gives, those left out left out. */
function givenFields(given: GivenFields): Partial<ExperimentSetup> {
  return Object.fromEntries(
    Object.entries(given).filter(([, value]) => value !== undefined),
  ) as Partial<ExperimentSetup>;
}

/** The fields given as a card reads them: the checks and the usage cap in words. */
function worded<Fields extends object>(fields: Fields): Fields {
  const { checks, usageCap } = fields as Partial<ExperimentSetup>;
  return {
    ...fields,
    ...(checks && { checks: checksWords(checks) }),
    ...(usageCap && { usageCap: usageCapWords(usageCap) }),
  };
}
