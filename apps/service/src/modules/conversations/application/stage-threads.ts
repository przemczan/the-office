import { randomUUID } from "node:crypto";
import { Injectable, Logger, Optional } from "@nestjs/common";
import type { DomainEvent } from "../../../platform/events/domain-event.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { AsyncChannel } from "../../../platform/streams/async-channel.js";
import {
  EngineModels,
  EngineSessions,
  engineThroughStandIns,
  type Effort,
  type EngineId,
  type EngineModel,
  type UsageWindowName,
} from "../../engine/index.js";
import { SessionMcpServers, type LeftOutMcpServer } from "../../mcp-servers/index.js";
import { PromptTemplates, type PromptTexts } from "../../prompt-templates/index.js";
import {
  Duties,
  EngineCascade,
  mcpToolSettingsFor,
  RoleCards,
  type AuthorityInEffect,
  type McpToolSettings,
  type SessionRole,
} from "../../people/index.js";
import { ApprovalHolds } from "./approval-holds.js";
import { SessionSkills } from "../../skills/index.js";
import {
  taskThreadBrief,
  withFilesSpaces,
  withAndroidEmulator,
  withInstalledApps,
  withRoutine,
  type Brief,
} from "../domain/brief.js";
import { COPY_TO_WORKTREE_TOOL, withWorktreeTools } from "../domain/files-space-tool-names.js";
import { BRIEF_TEMPLATES } from "../domain/brief-templates.js";
import {
  decideContext,
  DEFAULT_CONTEXT_POLICY_SETTINGS,
  type ContextDecision,
} from "../domain/context-policy.js";
import {
  limitReached,
  stageLimitsWithin,
  type StageContextLimit,
  type StageContextLimits,
} from "../domain/stage-context-limits.js";
import {
  decisionSummary,
  onlyChoice,
  type Decision,
  type Recommendation,
} from "../domain/decision.js";
import type {
  Message,
  MessageDelivery,
  MessageDraft,
  StageWorkClosing,
} from "../domain/message.js";
import { handWrittenGroupOf, narrowedStageTools } from "../domain/hand-written-tool-groups.js";
import { isOffered, offeredTools } from "../domain/office-tool-ruling.js";
import { BriefFilesSpaceRegistry } from "./brief-files-space-registry.js";
import { BriefAndroidEmulatorRegistry } from "./brief-android-emulator-registry.js";
import { BriefInstalledAppRegistry } from "./brief-installed-app-registry.js";
import { BriefRoutineRegistry } from "./brief-routine-registry.js";
import { SessionMemory } from "./session-memory.js";
import {
  openingMessage,
  withLeftOutServers,
  STAGE_AUTHORITY_OFFICE_TOOLS,
  sessionOfficeTools,
  stageCapabilityOfficeTools,
  type HeldDuties,
  type SessionPerson,
} from "../domain/session-instructions.js";
import {
  SESSION_INSTRUCTION_TEMPLATES,
  STAGE_HARD_LIMIT,
  STAGE_SOFT_LIMIT,
  stageLimitMessage,
  workThreadInstructions,
} from "../domain/session-instruction-templates.js";
import {
  addTokens,
  cascadeLocationOf,
  NO_TOKENS,
  type Home,
  type SessionStandIn,
  type Thread,
  type ThreadSession,
  type TokenTotals,
} from "../domain/thread.js";
import {
  beginStageWork,
  chooseOverride,
  countRunningTurn,
  endStageWork,
  endTurn,
  failAnswer,
  freshSession,
  logMessages,
  markDelivery,
  moveSessionBack,
  readRunningContext,
  restartStageSession,
  startExperimentThread,
  startStageThread,
  type StageWorkEnding,
  type ThreadChange,
} from "../domain/thread-changes.js";
import { ThreadNotFound } from "../domain/thread-not-found.js";
import { SwitchFailed } from "../domain/switch-failed.js";
import {
  undeliveredSince,
  waitingMessageIds,
  workWithUndelivered,
} from "../domain/undelivered-messages.js";
import { ThreadRepository } from "../ports/thread-repository.js";
import {
  LiveSessions,
  OpeningStopped,
  type SessionOpening,
  type SessionOwner,
} from "./live-sessions.js";
import { ThreadImages, type MessageImageContent } from "./thread-images.js";
import { sessionLogLines, type SessionEvent } from "./session-log.js";
import { SessionStartWatch } from "./session-start-watch.js";
import { carrySessionToEngine, type SessionCarrying } from "./session-carry.js";
import { SubAgentsAndProcesses, type FollowedSession } from "./sub-agents-and-processes.js";
import { ContextPolicySettingsService } from "./context-policy-settings.js";
import { OfficeInstructions } from "./office-instructions.js";
import { DrawnPartsText } from "../ports/drawn-parts-text.js";
import { ProjectBases } from "../ports/project-bases.js";
import { combinedMask, ProjectOutputMasks, type TextMask } from "../ports/project-output-masks.js";
import { FilesSpaceOutputMaskRegistry } from "./files-space-output-mask-registry.js";

type EngineSession = Awaited<ReturnType<EngineSessions["start"]>>;
type SessionSettings = Parameters<EngineSessions["start"]>[0]["settings"];

/** What the Stage gives its sessions, beside what the person's Role card does. */
export interface StageSessionSettings {
  /** What the person does in a Stage, added to their card's instructions; the same every Stage. */
  readonly instructions: string;
  /** The session's profile, but its MCP tools' settings as the card keeps them: those set only. */
  readonly profile: Omit<SessionSettings["profile"], "mcpTools"> & {
    readonly mcpTools: McpToolSettings;
  };
  readonly officeTools: readonly string[];
  /** The Stage's result schema, the same every Stage, so it stays in the cached prefix. */
  readonly outputSchema: NonNullable<SessionSettings["outputSchema"]>;
}

/** An Agent Stage beginning, as the Stage interpreter asks for its Stage Thread. */
export interface StageThreadRequest {
  readonly taskId: string;
  /** The Task's Project, whose Memory notes the person's session reads. */
  readonly projectId: string;
  /** The key of the Stage's Role, whose person works it. */
  readonly roleKey: string;
  readonly stageName: string;
  /** The Task's Initiative; undefined when the Task is in none. */
  readonly initiativeId: string | undefined;
  /** The Stage run's number, as the Task's Stage history counts them. */
  readonly stageRun: number;
  /** The Task's Pipeline's name, and its Project's, which the session's telemetry carries. */
  readonly pipelineName: string;
  readonly projectName: string;
  /** The Stage's own effort, the model and effort cascade's most specific level; undefined for none. */
  readonly effort: Effort | undefined;
  /** The session the Stage declares, which wins at a Stage boundary (spec §2.5). */
  /** Undefined lets the Context policy decide, as inside a Thread. */
  readonly declared: "fresh" | "continue" | "fresh-for-try" | undefined;
  /** The Stage Thread of the Task's previous Stage run, when an Agent worked it. */
  readonly previousThreadId: string | undefined;
  /**
   * When the Stage runs again after the user held its last run: its start. The user's messages
   * into the previous Thread since then that never reached the person go with the work.
   */
  readonly carryMessagesSince: Date | undefined;
  /** The Task's record a new session's Brief starts with, as the Stage interpreter words it. */
  readonly record: string;
  /** What the Stage asks of the person now: after the Brief, or alone in a continued session. */
  readonly work: string;
  /** The Task's worktree. */
  readonly folder: string;
  /** The Project's command environment. */
  readonly environment: Readonly<Record<string, string>>;
  readonly useProjectSkills: boolean;
  readonly projectSkillsOff: readonly string[];
  readonly session: StageSessionSettings;
  /**
   * The Stand-in Engines the Task's Start chose, each for a cascade's engine: the Stage Thread's
   * session runs on the stand-in while it is still in the Stand-in Engine list that applies.
   */
  readonly engineStandIns: readonly StageThreadStandIn[];
  /**
   * The Stage's context limits, its own or the Office defaults (spec §2.5); undefined for No limit.
   * The Thread caps them at the share of the model's window where a chat hands over.
   */
  readonly contextLimits: StageContextLimits | undefined;
}

/** A Stand-in Engine chosen at the Task's Start for the cascade's engine `engineId`, and why. */
export interface StageThreadStandIn {
  readonly engineId: EngineId;
  readonly standInId: EngineId;
  /** The cascade's engine's name as Start recorded it. */
  readonly engineName: string;
  readonly reason: string;
}

/** What decides a Stage's session: who works it, after which Thread, and the Brief's record. */
type StageSessionRequest = Pick<
  StageThreadRequest,
  "taskId" | "projectId" | "roleKey" | "declared" | "previousThreadId" | "record" | "engineStandIns"
> &
  Partial<Pick<StageThreadRequest, "effort" | "session">>;

/**
 * An Agent beginning, or going on with, a try of an Experiment (spec §2.21, "Who runs the tries"):
 * the session goes on in the Experiment's one Thread, with no Stand-in Engine and no MCP server.
 */
export interface ExperimentThreadRequest {
  readonly experimentId: string;
  /** The Experiment's title, which names its Thread. */
  readonly title: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly roleKey: string;
  /** The engine set on the Experiment; undefined for the cascade's. */
  readonly engineId: EngineId | undefined;
  /** The Experiment's Thread; undefined before its first try. */
  readonly threadId: string | undefined;
  /** Starts a fresh session in the Thread; otherwise the Context policy decides. */
  readonly fresh: boolean;
  /** What a new session's Brief starts with. */
  readonly record: string;
  /** What the person is asked now: after the Brief, or alone in a continued session. */
  readonly work: string;
  readonly folder: string;
  readonly environment: Readonly<Record<string, string>>;
  readonly useProjectSkills: boolean;
  readonly projectSkillsOff: readonly string[];
  readonly session: Pick<StageSessionSettings, "instructions" | "profile"> & {
    /** Its whole list: the person's Authority narrows it and adds nothing. */
    readonly officeTools: readonly string[];
    readonly editRefusal: NonNullable<SessionSettings["editRefusal"]>;
  };
  /** The context at which its session is replaced during a try; undefined for No limit. */
  readonly hardContextLimit: number | undefined;
  /** What the person is asked once their turn was stopped at that limit, before `restart`. */
  readonly hardLimitMessage: string;
  /** Told as the running turn's tokens grow, for the budget. */
  readonly onTurnTokens: (soFar: TokenTotals) => void;
}

/** What a session in a Stage Thread works on: a Stage of a Task, or an Experiment's tries. */
type WorkHome = Extract<Home, { kind: "task" | "experiment" }>;

/** A Stage's request, or an Experiment's in the same terms. */
type WorkRequest = Omit<StageThreadRequest, "taskId" | "session"> & {
  readonly home: WorkHome;
  readonly session: Omit<StageSessionSettings, "outputSchema"> &
    Partial<Pick<StageSessionSettings, "outputSchema">>;
  /** Set for an Experiment's tries alone. */
  readonly experiment?: Pick<
    ExperimentThreadRequest,
    "engineId" | "hardLimitMessage" | "onTurnTokens"
  > &
    Pick<ExperimentThreadRequest["session"], "editRefusal">;
};

/** What decides the session of a `WorkRequest`. */
type WorkSessionRequest = Pick<
  WorkRequest,
  | "home"
  | "projectId"
  | "roleKey"
  | "declared"
  | "previousThreadId"
  | "record"
  | "engineStandIns"
  | "experiment"
> &
  Partial<Pick<WorkRequest, "effort" | "session">>;

/** What a Stage's session would be were it to begin now. */
export interface StageSessionAhead {
  readonly move: ContextDecision["move"];
  readonly cacheWarm: boolean;
  readonly contextTokens: number;
  readonly briefTokens: number;
}

/** How a turn of the person's ended. */
export interface StageTurn {
  /** The turn's structured output; undefined when the engine gave none. */
  readonly output: unknown;
  /** Why the engine ended the turn without finishing it, in its words. */
  readonly problem: string | undefined;
  /** The turn's tokens, as the Thread counts them. */
  readonly tokens: TokenTotals;
  /** The session's context after the turn; undefined when its engine can't report it. */
  readonly context: StageTurnContext | undefined;
  /** Set when the engine refused the turn as a usage window is used up: which, and its reset. */
  readonly usedUpWindow?: { readonly window: string; readonly resetsAt: Date };
  /** Each time the engine tried a model call again during the turn, `at` as an ISO time. */
  readonly engineRetries?: readonly { readonly at: string; readonly reason: string }[];
}

/** A session's context after a turn, against its model's window. */
export interface StageTurnContext {
  readonly tokens: number;
  readonly window: number;
}

/**
 * A Decision the person asked in a Stage Thread, with the id it is answered by, as the Pipeline
 * keeps it: the Decision in one line, and its options and recommendation when it is exactly one
 * choice, none otherwise.
 */
export interface AskedDecision {
  readonly id: string;
  readonly question: string;
  readonly context: string;
  readonly options: readonly string[];
  readonly recommendation: Recommendation;
}

/**
 * The user's messages a Stage's work carries into its session, from the Thread they were written
 * in, by the id of The Office's message that carries them.
 */
interface CarriedMessages {
  readonly threadId: string;
  readonly messageIds: readonly string[];
  readonly carrierId: string;
}

/** A Stage's session at work in its Stage Thread, until the Stage ends it. */
export interface StageThread {
  readonly threadId: string;
  readonly move: ContextDecision;
  /**
   * The engine the session runs on now, by its id, which `switchTo` changes, and the model, by its
   * id there, which it keeps.
   */
  readonly engine: EngineId;
  readonly model: string;
  /** The engine the session's Stand-in Engine runs for now; undefined on the cascade's. */
  readonly standInFor?: SessionStandIn;
  /** The person's turn running now, as it ends. */
  nextTurn(): Promise<StageTurn>;
  /** The session's context: the last turn's reading, else the Thread session's; 0 with none. */
  contextTokens(): number;
  /**
   * Goes on with the session, idle after its engine refused a turn for the used-up window `why`, on
   * the Stand-in Engine `standIn` with the same model (spec 5.4): the session is carried over to it
   * and resumed there, the Thread logs an `engine-switched` line, and the user's messages still to
   * land go with the next turn. Throws `SwitchFailed` when it couldn't be carried over or resumed;
   * the Thread then stays on the engine it ran on, where its session resumes later.
   */
  switchTo(
    standIn: EngineModel,
    why: { readonly window: UsageWindowName; readonly resetsAt: Date },
  ): Promise<void>;
  /**
   * The latest Decision the person opened in the Thread since the Stage's work began, by
   * `open_decision` or `consult`, answered or not; undefined when they asked none.
   */
  askedDecision(): Promise<AskedDecision | undefined>;
  /** Logs `why`, sends the person The Office's `text`, and returns the turn that answers it. */
  send(text: string, why: string): Promise<StageTurn>;
  /**
   * Stops the person's running turn now (Stop, spec §2.4), a running command with it: the turn
   * ends interrupted. On an engine that can't interrupt, the session ends instead. Does nothing
   * between turns or once the session has ended.
   */
  interrupt(): Promise<void>;
  /**
   * The context limit the session passed, past which The Office asked the person for a Handover
   * note (spec §2.5): the hard one once both; undefined while it passed none, and again after
   * `restart`.
   */
  contextLimitPassed(): StageContextLimit | undefined;
  /**
   * Ends the session and goes on in a fresh one in the same Thread (spec §2.5): logs the restart
   * with the ended session's context and whether `handoverNote` was passed on, and starts the
   * person's turn with a Brief of the Task's `record`, made as a Stage's first session's is, then
   * `work`; `nextTurn` then reads it. The Thread's waiting messages and the Stage's work in it carry
   * on. Returns the message the fresh session started with.
   */
  restart(
    fresh: { readonly record: string; readonly work: string },
    handoverNote: string | undefined,
  ): Promise<string>;
  /** Ends the session, and with it every process the session left running; once. */
  endSession(): Promise<void>;
  /** Ends the Stage's work in the Thread, which then waits, and the session unless it has ended. */
  end(ending: Omit<StageWorkEnding, "roleKey">): Promise<void>;
}

/**
 * The Stage Threads on a Task's conversation (spec §2.4, §2.5): at each Agent Stage the Context
 * policy decides with the Stage's declared session whether the previous Stage's session continues
 * in its Thread, or a new Stage Thread starts with a Brief, for the same person or, at a change of
 * Role, as a hand-off. What the session reports goes into the Thread's log as it comes.
 */
@Injectable()
export class StageThreads {
  private readonly logger = new Logger(StageThreads.name);

  constructor(
    private readonly repository: ThreadRepository,
    private readonly roleCards: RoleCards,
    private readonly engineCascade: EngineCascade,
    private readonly engine: EngineSessions,
    private readonly sessionSkills: SessionSkills,
    private readonly sessionMcpServers: SessionMcpServers,
    private readonly events: EventBus,
    private readonly settings: ContextPolicySettingsService,
    private readonly memory: SessionMemory,
    private readonly approvalHolds: ApprovalHolds,
    private readonly officeInstructions: OfficeInstructions,
    private readonly masks: ProjectOutputMasks,
    private readonly filesSpaceMasks: FilesSpaceOutputMaskRegistry,
    private readonly subAgentsAndProcesses: SubAgentsAndProcesses,
    private readonly duties: Duties,
    private readonly schedule: Schedule,
    private readonly images: ThreadImages,
    private readonly engineModels: EngineModels,
    private readonly promptTemplates: PromptTemplates,
    private readonly lives: LiveSessions,
    private readonly bases: ProjectBases,
    private readonly drawnParts: DrawnPartsText,
    // Left out by test apps that don't give the Brief other modules' parts.
    @Optional() private readonly filesSpaces?: BriefFilesSpaceRegistry,
    @Optional() private readonly installedApps?: BriefInstalledAppRegistry,
    @Optional() private readonly routines?: BriefRoutineRegistry,
    @Optional() private readonly androidEmulators?: BriefAndroidEmulatorRegistry,
  ) {}

  /** The Stage's Brief followed by the parts other modules give, in the order a Thread's has them. */
  private async withOtherModulesParts(
    prompts: PromptTexts,
    brief: Brief,
    {
      home,
      roleKey,
      session,
    }: Pick<WorkRequest, "home" | "roleKey"> & Partial<Pick<WorkRequest, "session">>,
    authority: AuthorityInEffect,
  ): Promise<Brief> {
    if (home.kind === "experiment") return brief;
    const request = { taskId: home.taskId, roleKey, session };
    const routine = await this.routines?.forTask(request.taskId);
    const withApps = await this.withInstalledApps(
      prompts,
      await this.withFilesSpaces(prompts, withRoutine(prompts, brief, routine), request, authority),
      request,
      authority,
    );
    return this.withAndroidEmulator(prompts, withApps, request, authority);
  }

  /**
   * `brief` followed by how to use an Android emulator (spec 2.13.1 › The Agent's tools), where the
   * person's Android emulators isn't Never and one could start for the Task.
   */
  private async withAndroidEmulator(
    prompts: PromptTexts,
    brief: Brief,
    {
      taskId,
      session,
    }: { readonly taskId: string; readonly session: WorkRequest["session"] | undefined },
    authority: AuthorityInEffect,
  ): Promise<Brief> {
    if (!isOffered(authority.androidEmulators)) return brief;
    const couldStart = (await this.androidEmulators?.couldStartFor(taskId)) ?? false;
    if (!couldStart) return brief;
    return withAndroidEmulator(prompts, brief, session?.profile.run.kind === "anything");
  }

  /**
   * The Stage's Brief followed by the Files spaces and the Task's places (spec 2.5 › The Brief),
   * where the person's Read files isn't Never and Files gives the part; it says a copy is for
   * reading or building where the Stage's session has copy_to_worktree.
   */
  private async withFilesSpaces(
    prompts: PromptTexts,
    brief: Brief,
    request: Pick<StageThreadRequest, "taskId"> & {
      readonly session: WorkRequest["session"] | undefined;
    },
    authority: AuthorityInEffect,
  ): Promise<Brief> {
    if (!isOffered(authority.readFiles) || this.filesSpaces === undefined) return brief;
    const part = await this.filesSpaces.forWork({ kind: "task", id: request.taskId });
    if (part === undefined) return brief;
    const tools = request.session === undefined ? [] : stageListTools(request.session, authority);
    return withFilesSpaces(prompts, brief, part, {
      onWork: true,
      copiesToWorktree: tools.includes(COPY_TO_WORKTREE_TOOL),
    });
  }

  /**
   * `brief` followed by the Installed apps of the Task's Projects the person may see (spec 2.5 › The
   * Brief), where their Look at apps isn't Never.
   */
  private async withInstalledApps(
    prompts: PromptTexts,
    brief: Brief,
    { taskId, roleKey }: Pick<StageThreadRequest, "taskId" | "roleKey">,
    authority: AuthorityInEffect,
  ): Promise<Brief> {
    if (!isOffered(authority.lookAtApps) || this.installedApps === undefined) return brief;
    const apps = await this.installedApps.forPerson(roleKey, { kind: "task", id: taskId });
    return withInstalledApps(prompts, brief, apps);
  }

  /**
   * The Projects the session reads at their base branch: every one but the Task's own, and none in an
   * Experiment, whose tries are about its worktree alone.
   */
  private async otherProjects({
    home,
    projectId: ownProjectId,
  }: Pick<WorkRequest, "home" | "projectId">) {
    if (home.kind === "experiment") return [];
    return (await this.bases.list()).filter(({ projectId }) => projectId !== ownProjectId);
  }

  /** The Decisions the Brief lists; an Experiment has none. */
  private async answeredIn(home: WorkHome): Promise<readonly Decision[]> {
    return home.kind === "task" ? this.repository.answeredOn(home.taskId) : [];
  }

  /** Throws RoleNotFound when nobody fills the Stage's Role. */
  open(request: StageThreadRequest): Promise<StageThread> {
    return this.openWork(onTask(request));
  }

  /**
   * Opens the session of an Experiment's tries, in its Thread: a fresh one too, as an Experiment has
   * one Thread. Throws RoleNotFound when nobody fills the Role.
   */
  openForExperiment(request: ExperimentThreadRequest): Promise<StageThread> {
    return this.openWork(onExperiment(request));
  }

  /**
   * The person's last words in the Thread since `since`, their drawn parts as plain text; undefined
   * while they wrote none.
   */
  async lastWordsIn(threadId: string, since: Date): Promise<string | undefined> {
    const messages = await this.repository.messages(threadId);
    const last = messages
      .filter((message) => message.kind === "person")
      .findLast(({ at }) => at >= since);
    return last && this.drawnParts.of(last.text);
  }

  private async openWork(request: WorkRequest): Promise<StageThread> {
    const now = new Date();
    const { current, held, applying, standInFor, previous, brief, move, prompts } =
      await this.decide(request, now);
    const undelivered =
      previous && request.carryMessagesSince
        ? undeliveredSince(await this.repository.messages(previous.id), request.carryMessagesSince)
        : [];
    const carrying = {
      request: { ...request, work: workWithUndelivered(request.work, undelivered) },
      images: await this.images.contents(undelivered.flatMap(({ images = [] }) => images)),
      carried: (carrierId: string): CarriedMessages | undefined =>
        previous && undelivered.length > 0
          ? { threadId: previous.id, messageIds: undelivered.map(({ id }) => id), carrierId }
          : undefined,
    };
    if (move.move === "resume" && previous?.session) {
      return this.continueIn(
        previous,
        carrying,
        { held, applying, standInFor, move, brief, prompts },
        now,
      );
    }
    if (previous?.session) await this.forget(previous.session.id);
    // The user's choice is spent on this run, as a message spends it (`beginStageWork`).
    if (previous?.override) {
      await this.change(previous.id, (latest) => chooseOverride(latest, undefined, now));
    }
    return this.startIn(
      carrying,
      // A Task's next Stage opens a Thread of its own.
      request.home.kind === "experiment" ? previous?.id : undefined,
      current,
      { held, applying, standInFor, move, brief, prompts },
      now,
    );
  }

  /**
   * What `open` would decide for the Stage's session now, opening nothing: for what the all clear
   * shows will resume (spec §2.8).
   */
  async taskInSession(sessionId: string): Promise<string | undefined> {
    const home = (await this.repository.findBySession(sessionId))?.home;
    return home?.kind === "task" ? home.taskId : undefined;
  }

  async sessionAhead(request: StageSessionRequest): Promise<StageSessionAhead> {
    const { brief, move } = await this.decide(onTask(request), new Date());
    return {
      move: move.move,
      cacheWarm: move.cacheWarm,
      contextTokens: move.contextTokens,
      briefTokens: brief.tokens,
    };
  }

  /**
   * The Context policy's move for the Stage's session (spec §2.5): going on in its Thread, the
   * Stage takes the user's choice in that Thread's context label, which Resume's label shows; at a
   * Stage boundary the declared session wins. The engine and model come from the engine cascade
   * resolved for the Task (its own engine override, its Initiative's, its Project's and the
   * Office's levels); a changed engine starts the session fresh, a changed model alone resumes it.
   */
  private async decide(
    request: WorkSessionRequest,
    now: Date,
  ): Promise<
    StageSessionDecision & {
      readonly current: SessionRole;
      readonly previous: Thread | undefined;
    }
  > {
    const current = await this.roleCards.forNewSession(request.roleKey);
    const held = await this.duties.heldBy(request.roleKey);
    const location = cascadeLocationOf(request.home, request.projectId);
    const work = { stageEffort: request.effort };
    const chosen = request.experiment?.engineId;
    const cascade =
      chosen === undefined
        ? await this.engineCascade.of(request.roleKey, location, work)
        : await this.engineCascade.onEngine(request.roleKey, chosen, location, work);
    // Mapped before the Context policy compares it with the session's engine, so a session is
    // never resumed on another engine; a stand-in removed since, or no longer in the list that
    // applies, gives the cascade's back. Under an engine override no list applies (spec §5.4.6),
    // so an override turned on while the Task ran on a stand-in starts the next Stage fresh on it.
    const through = engineThroughStandIns(
      cascade.engineId,
      request.engineStandIns,
      await this.engineModels.engines(),
      cascade.standIns.engineIds,
    );
    // On a Stand-in Engine, of the same type or another, the person works with their model and
    // effort for its type.
    const landed =
      through === cascade.engineId
        ? cascade
        : await this.engineCascade.onEngine(request.roleKey, through, location, work);
    const applying: StageEngine = {
      engineId: landed.engineId,
      model: landed.model,
      effort: landed.effort,
      // Of the engine the session landed on, the cascade's or a stand-in (spec §5.4.5).
      ...(landed.gaveWay !== undefined && { gaveWay: landed.gaveWay }),
    };
    const standIn =
      applying.engineId === cascade.engineId
        ? undefined
        : request.engineStandIns.find(({ engineId }) => engineId === cascade.engineId);
    const standInFor: SessionStandIn | undefined = standIn && {
      engineId: standIn.engineId,
      engineName: standIn.engineName,
      reason: standIn.reason,
    };
    const previous = await this.previousThread(request.previousThreadId);
    const prompts = await this.promptTemplates.textsOf([
      ...BRIEF_TEMPLATES,
      ...SESSION_INSTRUCTION_TEMPLATES,
    ]);
    const brief = await this.withOtherModulesParts(
      prompts,
      taskThreadBrief(prompts, {
        record: request.record,
        continuing: false,
        answered: await this.answeredIn(request.home),
        open: undefined,
        memory: await this.memory.forBrief(request.roleKey, {
          kind: "project",
          projectId: request.projectId,
        }),
        otherProjects: await this.otherProjects(request),
      }),
      request,
      current.authority,
    );
    const move = decideContext(
      {
        now,
        session: previous?.session,
        roleKey: request.roleKey,
        sessionDefault: current.card.sessionDefault,
        engineId: applying.engineId,
        forced: cascade.standIns.from === "none",
        override: request.declared === undefined ? previous?.override : undefined,
        declared: request.declared,
        briefTokens: brief.tokens,
        heldDuties: held,
      },
      await this.settings.current(),
    );
    return { current, held, applying, standInFor, previous, brief, move, prompts };
  }

  /**
   * Ends the Stage's work in a Thread whose session The Office lost as it stopped, found as it
   * starts again (spec §2.4): the user's messages still waiting to land never will, so they are
   * marked not delivered and go with the Stage's next run as after a Stop, and the Thread closes
   * with why the Stage ended. Returns the Decision the person opened since the run `began`, answered
   * or not, for the run to keep.
   */
  async endLeftRunning(
    threadId: string,
    closing: StageWorkClosing,
    began: Date,
  ): Promise<AskedDecision | undefined> {
    await this.mark(
      threadId,
      waitingMessageIds(await this.repository.messages(threadId)),
      "not-delivered",
    );
    await this.change(threadId, (latest) =>
      endStageWork(
        latest,
        { roleKey: latest.roleKey, handoverNote: undefined, closing },
        new Date(),
      ),
    );
    return this.askedIn(threadId, began);
  }

  /**
   * The person's own latest Decision in the Thread, when they opened it since `began`, answered or
   * not: the user may answer it while the Stage still runs, and the Pipeline then reads the answer
   * as the run keeps it.
   */
  private async askedIn(threadId: string, began: Date): Promise<AskedDecision | undefined> {
    const asked = (await this.repository.decisionsIn(threadId)).findLast(
      ({ roleKey, askedAt }) => roleKey !== undefined && askedAt >= began,
    );
    if (!asked) return undefined;
    const choice = onlyChoice(asked);
    return {
      id: asked.id,
      question: decisionSummary(asked),
      context: asked.context,
      options: choice?.options ?? [],
      recommendation: choice?.recommendation ?? { option: 0, reason: "" },
    };
  }

  private async previousThread(id: string | undefined): Promise<Thread | undefined> {
    if (id === undefined) return undefined;
    const thread = await this.repository.find(id);
    if (!thread) throw new ThreadNotFound(id);
    return thread;
  }

  /**
   * The previous Stage's session goes on in its Thread, given the Stage's work alone, on its own
   * engine and the model the cascade gives now.
   */
  private async continueIn(
    previous: Thread,
    { request, images, carried }: Carrying,
    { applying, move, brief }: StageSessionDecision,
    now: Date,
  ): Promise<StageThread> {
    const session = previous.session;
    if (!session) throw new Error(`Thread ${previous.id} has no session to continue.`);
    const role = await this.roleCards.forResumedSession(session.roleKey, session.cardVersion);
    const office = await this.officeInstructions.forResumedSession(
      session.officeInstructionsVersion,
    );
    const person = { ...role, officeInstructions: office.text };
    const contextLimits = await this.contextLimitsOn(session.engineId, request.contextLimits);
    await this.change(previous.id, (latest) =>
      beginStageWork(
        latest,
        {
          personName: role.card.name,
          decision: move,
          newSession: undefined,
          brief: brief.text,
          contextLimits,
        },
        now,
      ),
    );
    const start = this.startWatch(previous.id, session, role.card.name, "resume");
    const reopening: Reopening = {
      threadId: previous.id,
      request,
      person,
      effort: applying.effort,
    };
    const { opened, canInterrupt, leftOut } = await this.opening(
      start,
      previous.id,
      undefined,
      (opening) => this.reopen(session, reopening, applying, start, opening),
    );
    await this.sayModelGaveWay(previous.id, role.card.name, applying);
    const work = { id: randomUUID(), text: request.work };
    opened.send(
      {
        ...work,
        text: withLeftOutServers(work.text, leftOut),
        ...(images.length > 0 && { images }),
      },
      "later",
    );
    return this.live(
      {
        threadId: previous.id,
        roleKey: role.roleKey,
        personName: role.card.name,
        engine: session.engineId,
        // A continued session stays on its engine, as it started: a stand-in or the cascade's.
        standInFor: session.standInFor,
        canInterrupt,
        contextTokens: session.contextTokens,
        contextLimits,
        contextWindow: session.contextWindow,
        reopening,
        model: applying.model,
        folder: request.folder,
        mask: combinedMask(await this.masks.outputMaskOf(request.projectId), this.filesSpaceMasks),
        home: request.home,
        began: now,
        subAgentsLabel: `${role.card.name}'s Sub-agents ${placeWords(request)}`,
      },
      move,
      opened,
      start,
      carried(work.id),
    );
  }

  /**
   * A new session, which starts with the Brief and the work, in the Thread `goingOnIn`, or in a new
   * Stage Thread.
   */
  private async startIn(
    { request, images, carried }: Carrying,
    goingOnIn: string | undefined,
    role: SessionRole,
    { held, applying, standInFor, move, brief, prompts }: StageSessionDecision,
    now: Date,
  ): Promise<StageThread> {
    const threadId = goingOnIn ?? (await this.addThread(request, now));
    const contextLimits = await this.contextLimitsOn(applying.engineId, request.contextLimits);
    const started = await this.startSession(
      { threadId, request, role, held, applying, standInFor, prompts },
      (session) =>
        this.change(threadId, (latest) =>
          beginStageWork(
            latest,
            {
              personName: role.card.name,
              decision: move,
              newSession: session,
              brief: brief.text,
              contextLimits,
            },
            now,
          ),
        ),
      { text: openingMessage(brief.text, request.work), images },
      now,
    );
    await this.sayModelGaveWay(threadId, role.card.name, applying);
    return this.live(
      {
        threadId,
        roleKey: role.roleKey,
        personName: role.card.name,
        engine: applying.engineId,
        standInFor,
        canInterrupt: started.canInterrupt,
        contextTokens: 0,
        contextLimits,
        contextWindow: undefined,
        reopening: started.reopening,
        model: applying.model,
        folder: request.folder,
        mask: combinedMask(await this.masks.outputMaskOf(request.projectId), this.filesSpaceMasks),
        home: request.home,
        began: now,
        subAgentsLabel: `${role.card.name}'s Sub-agents ${placeWords(request)}`,
      },
      move,
      started.opened,
      started.start,
      carried(started.firstMessageId),
    );
  }

  private async addThread(
    { home, roleKey, stageName: title }: WorkRequest,
    now: Date,
  ): Promise<string> {
    const { thread, event } =
      home.kind === "task"
        ? // As the planning Thread's "Planning": the web adds the person, as "Implement · Ada".
          startStageThread(randomUUID(), { taskId: home.taskId, roleKey, title }, now)
        : startExperimentThread(
            randomUUID(),
            { experimentId: home.experimentId, roleKey, title },
            now,
          );
    await this.repository.add(thread);
    await this.events.publish(event);
    return thread.id;
  }

  /**
   * Opens a new session for the person in the Stage Thread, on the engine `applying` gives, with
   * the current Office instructions: `record` keeps it on the Thread first, then the session starts
   * with `first`, as a new Stage Thread's does with its Brief and a restarted one with the Brief
   * Pipelines gives.
   */
  private async startSession(
    {
      threadId,
      request,
      role,
      held,
      applying,
      standInFor,
      prompts,
    }: Pick<StageSessionDecision, "held" | "applying" | "standInFor" | "prompts"> & {
      readonly threadId: string;
      readonly request: WorkRequest;
      readonly role: SessionRole;
    },
    record: (session: ThreadSession) => Promise<unknown>,
    first: { readonly text: string; readonly images: readonly MessageImageContent[] },
    now: Date,
  ): Promise<StartedSession> {
    const office = await this.officeInstructions.current();
    const session = freshSession(
      randomUUID(),
      {
        ...role,
        officeInstructionsVersion: office.version,
        engineId: applying.engineId,
        changesAllowed: false,
        heldDuties: held,
        standInFor,
      },
      now,
    );
    await record(session);
    const firstMessageId = randomUUID();
    const person = { ...role, officeInstructions: office.text };
    let canInterrupt = false;
    const start = this.startWatch(threadId, session, role.card.name, "start");
    const opened = await this.opening(start, threadId, session, async (opening) => {
      canInterrupt = (await this.engine.capabilitiesOf(applying.engineId)).interrupt;
      opening.check();
      if (!request.experiment) this.refreshBasesMeanwhile(threadId);
      const skills = await this.sessionSkills.prepare({
        sessionId: session.id,
        roleKey: role.roleKey,
        project: {
          id: request.projectId,
          folder: request.folder,
          useProjectSkills: request.useProjectSkills,
          projectSkillsOff: request.projectSkillsOff,
        },
      });
      opening.check();
      start.at("preparing MCP servers");
      const servers = request.experiment
        ? NO_MCP_SERVERS
        : await this.sessionMcpServers.prepare({
            sessionId: session.id,
            roleKey: role.roleKey,
            projectId: request.projectId,
            workingFolder: request.folder,
          });
      opening.check();
      start.at("starting on the engine");
      const started = await this.engine.start({
        id: session.id,
        settings: this.settingsOf(
          prompts,
          threadId,
          session,
          request,
          person,
          applying,
          applying.effort,
          skills,
          servers.servers,
        ),
        brief: {
          id: firstMessageId,
          text: withLeftOutServers(first.text, servers.leftOut),
          ...(first.images.length > 0 && { images: first.images }),
        },
      });
      await this.lives.run(opening, started);
      return started;
    });
    return {
      opened,
      canInterrupt,
      start,
      firstMessageId,
      reopening: { threadId, request, person, effort: applying.effort },
    };
  }

  /**
   * The Thread's line saying the person works with the engine's default model, as the model a level
   * of the cascade set isn't offered there (spec §5.4.5); nothing when none gave way.
   */
  private async sayModelGaveWay(
    threadId: string,
    personName: string,
    { engineId, model, gaveWay }: StageEngine,
  ): Promise<void> {
    if (gaveWay === undefined) return;
    await this.log(threadId, [
      {
        kind: "model-gave-way",
        personName,
        model,
        engineName: await this.engine.nameOf(engineId),
        notOffered: gaveWay,
      },
    ]);
  }

  /** The Stage's context limits on `engineId`: none on an engine that doesn't report its context. */
  private async contextLimitsOn(
    engineId: EngineId,
    limits: StageContextLimits | undefined,
  ): Promise<StageContextLimits | undefined> {
    return limits && (await this.engine.reportsContext(engineId)) ? limits : undefined;
  }

  /** Writes the opening of the Stage Thread's session into the service log. */
  private startWatch(
    threadId: string,
    { id, engineId }: ThreadSession,
    personName: string,
    move: "start" | "resume",
  ): SessionStartWatch {
    const start = new SessionStartWatch(
      { threadId, sessionId: id, engineId, personName, move },
      this.schedule,
      this.logger,
    );
    // A Stage's session waits for no other and for no refresh: its worktree is the Task's own, and
    // the bases refresh meanwhile.
    start.at("preparing skills");
    return start;
  }

  /**
   * Checks the base branches the Stage's session reads out afresh, without holding its start: the
   * sweep is git work for every Project, while the session reads its own Project in its worktree
   * and the others only as read-only context, each as its checkout stands (spec §2.4.1).
   */
  private refreshBasesMeanwhile(threadId: string): void {
    this.bases.refresh().then(
      (projects) =>
        this.logger.log(`Thread ${threadId} reads ${projects.length} Projects' base branches.`),
      (error: unknown) =>
        this.logger.warn(`Thread ${threadId}'s base branches weren't refreshed: ${String(error)}`),
    );
  }

  /**
   * Opens the session as one opening of the Thread's (`LiveSessions`), or logs why it didn't open
   * and the Thread waits: a new session that never ran gives way to none, and its skills go, its
   * engine files too when it was stopped as the engine started it.
   */
  private async opening<Opened>(
    start: SessionStartWatch,
    threadId: string,
    newSession: ThreadSession | undefined,
    open: (opening: SessionOpening) => Promise<Opened>,
  ): Promise<Opened> {
    const opening = this.lives.beginOpening(threadId, OWNER);
    try {
      const opened = await open(opening);
      start.at("waiting for the engine's first event");
      return opened;
    } catch (error) {
      const stopped = error instanceof OpeningStopped;
      if (stopped) start.ended();
      else start.failed(error);
      const unopened = newSession && { sessionId: newSession.id, previous: undefined };
      await this.change(threadId, (latest) =>
        failAnswer(latest, messageOf(error), new Date(), unopened),
      );
      if (newSession) {
        if (stopped) await this.forgetEngineFiles(newSession);
        await this.forget(newSession.id);
      }
      throw error;
    } finally {
      this.lives.settle(opening);
    }
  }

  /**
   * Resumes the Thread's session on its engine, `session.engineId`, with the model `applying` gives,
   * its skills and MCP servers rebuilt: as a Stage goes on in the Thread, or on a Stand-in Engine.
   */
  private async reopen(
    session: ThreadSession,
    { threadId, request, person, effort }: Reopening,
    applying: EngineModel,
    start: SessionStartWatch,
    opening: SessionOpening,
  ): Promise<Reopened> {
    const canInterrupt = (await this.engine.capabilitiesOf(session.engineId)).interrupt;
    // Loaded again, as a Stand-in switch resumes a session long after the Stage opened it.
    const prompts = await this.promptTemplates.textsOf(SESSION_INSTRUCTION_TEMPLATES);
    opening.check();
    if (!request.experiment) this.refreshBasesMeanwhile(threadId);
    const skills = await this.sessionSkills.rebuild(session.id);
    opening.check();
    start.at("preparing MCP servers");
    const servers = request.experiment
      ? NO_MCP_SERVERS
      : await this.sessionMcpServers.rebuild(session.id, request.folder);
    opening.check();
    start.at("starting on the engine");
    const opened = await this.engine.resume(
      session.id,
      this.settingsOf(
        prompts,
        threadId,
        session,
        request,
        person,
        applying,
        effort,
        skills,
        servers.servers,
      ),
    );
    await this.lives.run(opening, opened);
    return { opened, canInterrupt, leftOut: servers.leftOut };
  }

  private settingsOf(
    prompts: PromptTexts,
    threadId: string,
    { id, engineId }: ThreadSession,
    request: WorkRequest,
    {
      roleKey,
      card,
      authority,
      mcpToolDefault,
      officeInstructions,
    }: SessionRole & Pick<SessionPerson, "officeInstructions">,
    applying: EngineModel,
    effort: Effort | null,
    skills: Awaited<ReturnType<SessionSkills["prepare"]>>,
    mcpServers: SessionSettings["mcpServers"],
  ): SessionSettings {
    return {
      engineId,
      model: applying.model,
      folder: request.folder,
      // The other Projects' base branches, read-only: the fence refuses a write outside the worktree.
      readableFolders: request.experiment ? [] : [this.bases.folder],
      environment: request.environment,
      effort: effort ?? undefined,
      instructions: workThreadInstructions(
        prompts,
        { card, officeInstructions },
        request.session.instructions,
      ),
      skills: {
        folder: skills.folder,
        names: skills.names,
        expected: skills.expected,
        userOnly: skills.userOnly,
        overrides: skills.overrides,
      },
      profile: {
        ...request.session.profile,
        mcpTools: mcpToolSettingsFor(request.session.profile.mcpTools, mcpServers, mcpToolDefault),
      },
      ...(request.experiment && { editRefusal: request.experiment.editRefusal }),
      officeTools: request.experiment
        ? narrowedStageTools(request.session.officeTools, authority)
        : sessionOfficeTools(
            [
              ...stageListTools(request.session, authority),
              ...stageAuthorityTools(authority),
              ...stageCapabilityOfficeTools(card.capabilities),
            ],
            { card },
          ),
      // A Stage loads every tool its list holds (spec 2.5 › The Brief).
      homeAreas: "all",
      mcpServers,
      outputSchema: request.session.outputSchema,
      // The end of the turn is the Stage's result, so no Sub-agent may outlive it (spec §2.9).
      subAgentsInForeground: true,
      approvalHold: this.approvalHolds.of(id, mcpServers),
      officeToolRuling: this.approvalHolds.ruling,
      turnLabel: `${card.name} ${placeWords(request)}`,
      telemetry:
        request.home.kind === "task"
          ? stageThreadTelemetry(threadId, roleKey, { ...request, taskId: request.home.taskId })
          : experimentThreadTelemetry(threadId, roleKey, request.home, request.projectName),
    };
  }

  /**
   * The Stage's session at work in its Thread. The user's messages its work carries are waiting
   * again, and delivered once a turn has taken the work, as a barge-in is. The engine session is
   * held as it stands now: `switchTo` replaces it with the same session resumed on a Stand-in Engine.
   */
  private async live(
    {
      threadId,
      roleKey,
      personName,
      engine: startedOn,
      standInFor: startedFor,
      canInterrupt: startedInterruptible,
      contextTokens: contextBefore,
      contextLimits,
      contextWindow,
      reopening: openedWith,
      model,
      folder,
      mask,
      home,
      began,
      subAgentsLabel,
    }: StageWorkPlace,
    move: ContextDecision,
    opened: EngineSession,
    start: SessionStartWatch,
    carried: CarriedMessages | undefined,
  ): Promise<StageThread> {
    let carrying = carried;
    if (carrying) await this.mark(carrying.threadId, carrying.messageIds, "waiting");
    let session = opened;
    let engine = startedOn;
    let standInFor = startedFor;
    let canInterrupt = startedInterruptible;
    let contextTokens = contextBefore;
    let reopening = openedWith;
    // The context limits the session works under (spec §2.5), capped by its window once known, and
    // the session's latest reading against them.
    let limits = contextLimits;
    let window = contextWindow;
    let latestContext = contextBefore;
    let limitPassed: StageContextLimit | undefined;
    // The Office's own message about a limit, until a turn takes it; a turn ended before it landed
    // is followed by one the engine starts with it.
    let officeMessageId: string | undefined;
    // The turn The Office stopped at the hard limit, until it ends; or the session it ended there,
    // on an engine that can't stop a turn.
    let stoppingAtHardLimit = false;
    let endedAtHardLimit = false;
    // MCP servers a resume on a Stand-in Engine left out, which The Office's next message names.
    let leftOut: readonly LeftOutMcpServer[] = [];
    const followed = (sessionId: string): FollowedSession => ({
      threadId,
      home,
      sessionId,
      folder,
      mask,
      subAgentsLabel,
    });
    let reading = this.read(session, followed(session.id), start);
    let events = reading.turnEvents[Symbol.asyncIterator]();
    const logger = { roleKey, folder, handingOver: false, mask };
    // Each to the session running then, which `LiveSessions` holds as the Stage swaps it.
    const bargeIns = this.lives.answerBegins(threadId, true);
    const turnBegan = (): void => this.lives.turnBegan(threadId, session);
    const effectiveLimits = (): StageContextLimits | undefined =>
      limits && stageLimitsWithin(limits, window, DEFAULT_CONTEXT_POLICY_SETTINGS.handOverAtShare);
    const sendOffice = (text: string, priority: "next" | "later"): void => {
      officeMessageId = randomUUID();
      session.send({ id: officeMessageId, text }, priority);
    };
    const limitMessage = async (passed: StageContextLimit, limit: number): Promise<string> =>
      openedWith.request.experiment?.hardLimitMessage ??
      stageLimitMessage(
        await this.promptTemplates.textsOf([STAGE_SOFT_LIMIT, STAGE_HARD_LIMIT]),
        passed,
        limit,
      );
    // Past the soft limit the person is told once, at the running turn's next safe point, to hand
    // over; past the hard one the turn stops, and the person is asked for the note as it ends.
    const watchLimits = async (tokens: number): Promise<void> => {
      const within = effectiveLimits();
      const passed = within && limitReached(within, tokens);
      if (!within || !passed || passed === limitPassed || limitPassed === "hard") return;
      limitPassed = passed;
      await this.log(threadId, [
        { kind: "stage-context-limit", limit: passed, contextTokens: tokens },
      ]);
      if (passed === "soft") {
        sendOffice(await limitMessage("soft", within.soft), "next");
        return;
      }
      stoppingAtHardLimit = true;
      if (canInterrupt) {
        try {
          await session.interrupt();
          return;
        } catch (error) {
          this.logger.warn(`Thread ${threadId}'s turn wasn't interrupted: ${messageOf(error)}`);
        }
      }
      // The session ends instead: its turn ends with it, and the Stage goes on in a fresh one.
      stoppingAtHardLimit = false;
      endedAtHardLimit = true;
      await closeSession();
    };
    // A turn ended before the user's message landed, or The Office's, is followed by one the engine
    // starts with it: the Stage reads that one, with the tokens of both. So is a turn stopped at the
    // hard limit, by the one answering The Office's ask for the Handover note.
    const nextTurn = async (): Promise<StageTurn> => {
      let earlierTokens = NO_TOKENS;
      const engineRetries: { readonly at: string; readonly reason: string }[] = [];
      for (;;) {
        const next = await events.next();
        if (next.done) {
          if (!endedAtHardLimit) throw new Error("The session ended before the Stage's turn did.");
          this.lives.turnEnded(threadId, session);
          return {
            output: undefined,
            problem: "The session passed its hard context limit and ended.",
            tokens: earlierTokens,
            context: window === undefined ? undefined : { tokens: latestContext, window },
          };
        }
        if (next.value.kind === "turn-ended") {
          const turn = await this.turnEnded(threadId, session, engine, next.value);
          if (turn.context) {
            contextTokens = turn.context.tokens;
            latestContext = turn.context.tokens;
            window = turn.context.window;
          }
          const completed = next.value.outcome === "completed";
          const { delivered, stillToLand } = bargeIns.turnEnded(
            next.value.consumedMessageIds,
            completed,
          );
          await this.mark(threadId, delivered, "delivered");
          if (carrying && next.value.consumedMessageIds.includes(carrying.carrierId)) {
            await this.mark(carrying.threadId, carrying.messageIds, "delivered");
            carrying = undefined;
          }
          if (officeMessageId && next.value.consumedMessageIds.includes(officeMessageId)) {
            officeMessageId = undefined;
          }
          if (stoppingAtHardLimit) {
            stoppingAtHardLimit = false;
            earlierTokens = addTokens(earlierTokens, turn.tokens);
            sendOffice(
              await limitMessage("hard", effectiveLimits()?.hard ?? latestContext),
              "later",
            );
            turnBegan();
            bargeIns.turnStarted();
            continue;
          }
          if (!stillToLand && !(completed && officeMessageId)) {
            this.lives.turnEnded(threadId, session);
            officeMessageId = undefined;
            return {
              ...turn,
              tokens: addTokens(earlierTokens, turn.tokens),
              ...(engineRetries.length > 0 && { engineRetries }),
            };
          }
          if (!stillToLand) bargeIns.turnStarted();
          earlierTokens = addTokens(earlierTokens, turn.tokens);
          continue;
        }
        if (next.value.kind === "turn-tokens") {
          const { soFar } = next.value;
          openedWith.request.experiment?.onTurnTokens(soFar);
          await this.change(threadId, (thread) => countRunningTurn(thread, soFar, new Date()));
          continue;
        }
        if (next.value.kind === "context-read") {
          const { tokens } = next.value;
          latestContext = tokens;
          await this.change(threadId, (thread) => readRunningContext(thread, tokens, new Date()));
          await watchLimits(tokens);
          continue;
        }
        if (next.value.kind === "engine-retry") {
          const reason = logger.mask.mask(next.value.reason);
          engineRetries.push({ at: new Date().toISOString(), reason });
          continue;
        }
        const lines = sessionLogLines(next.value, logger);
        if (lines.length > 0) await this.log(threadId, lines);
      }
    };
    // The engine session held now ends once, and with it what it left running.
    let closing: Promise<void> | undefined;
    const closeSession = (): Promise<void> => {
      const ending = session;
      const ended = reading.finished;
      closing ??= (async () => {
        await this.lives.endSession(threadId, ending);
        await ended;
      })();
      return closing;
    };
    let sessionEnded: Promise<void> | undefined;
    const endSession = (): Promise<void> => {
      sessionEnded ??= (async () => {
        await this.mark(threadId, this.lives.closeBargeIns(threadId), "not-delivered");
        if (carrying) await this.mark(carrying.threadId, carrying.messageIds, "not-delivered");
        carrying = undefined;
        await closeSession();
      })();
      return sessionEnded;
    };
    const switchTo = async (
      standIn: EngineModel,
      why: { readonly window: UsageWindowName; readonly resetsAt: Date },
    ): Promise<void> => {
      const from = engine;
      const failed = (cause: unknown) => new SwitchFailed(threadId, from, standIn.engineId, cause);
      if (sessionEnded) throw failed(new Error("The Stage's session has ended."));
      const before = { engineId: from, standInFor };
      // Copied, then recorded, then resumed: at a crash in between, the engine the Thread records
      // holds its session.
      let moved: ThreadSession;
      let names: { readonly fromName: string; readonly toName: string };
      try {
        await closeSession();
        ({ session: moved, ...names } = await carrySessionToEngine(
          this.carrying,
          threadId,
          session.id,
          { from, to: standIn.engineId, ...why },
        ));
      } catch (error) {
        throw failed(error);
      }
      const watch = this.startWatch(threadId, moved, personName, "resume");
      const switching = this.lives.beginOpening(threadId, OWNER);
      let reopened: Reopened;
      try {
        reopened = await this.reopen(moved, reopening, standIn, watch, switching);
        // Between turns, as it was: the next message The Office sends starts one.
        this.lives.turnEnded(threadId, reopened.opened);
        watch.at("waiting for the engine's first event");
      } catch (error) {
        watch.failed(error);
        await this.change(threadId, (latest) =>
          moveSessionBack(latest, { from: standIn.engineId, to: before }, new Date()),
        );
        // The line logged as it moved said it went on there: this one says it didn't.
        await this.log(threadId, [
          {
            kind: "failure",
            reason: `The session didn't resume on ${names.toName}, so it stays on ${names.fromName}: ${messageOf(error)}`,
          },
        ]);
        throw failed(error);
      } finally {
        this.lives.settle(switching);
      }
      session = reopened.opened;
      closing = undefined;
      reading = this.read(session, followed(session.id), watch);
      events = reading.turnEvents[Symbol.asyncIterator]();
      engine = standIn.engineId;
      standInFor = moved.standInFor;
      canInterrupt = reopened.canInterrupt;
      leftOut = reopened.leftOut;
      limits = await this.contextLimitsOn(engine, limits);
      // The new session never got what was sent into the old one: it goes with the next turn.
      bargeIns.sessionReplaced();
    };
    const restart = async (
      fresh: { readonly record: string; readonly work: string },
      handoverNote: string | undefined,
    ): Promise<string> => {
      if (sessionEnded) throw new Error("The Stage's session has ended.");
      const ended = { id: session.id, contextTokens: latestContext };
      await closeSession();
      await this.forget(ended.id);
      const { request } = reopening;
      const prompts = await this.promptTemplates.textsOf([
        ...BRIEF_TEMPLATES,
        ...SESSION_INSTRUCTION_TEMPLATES,
      ]);
      const role = await this.roleCards.forNewSession(roleKey);
      // Briefed as the Stage's first session is, with the Memory and answered Decisions as they are now.
      const brief = (
        await this.withOtherModulesParts(
          prompts,
          taskThreadBrief(prompts, {
            record: fresh.record,
            continuing: true,
            answered: await this.answeredIn(request.home),
            open: undefined,
            memory: await this.memory.forBrief(roleKey, {
              kind: "project",
              projectId: request.projectId,
            }),
            otherProjects: await this.otherProjects(request),
          }),
          request,
          role.authority,
        )
      ).text;
      const first = openingMessage(brief, fresh.work);
      const started = await this.startSession(
        {
          threadId,
          request,
          role,
          held: await this.duties.heldBy(roleKey),
          applying: { engineId: engine, model, effort: reopening.effort },
          standInFor,
          prompts,
        },
        (newSession) =>
          this.change(threadId, (latest) =>
            restartStageSession(
              latest,
              {
                newSession,
                contextTokens: ended.contextTokens,
                handoverNotePassedOn: handoverNote !== undefined,
                brief,
              },
              new Date(),
            ),
          ),
        { text: first, images: [] },
        new Date(),
      );
      session = started.opened;
      closing = undefined;
      reading = this.read(session, followed(session.id), started.start);
      events = reading.turnEvents[Symbol.asyncIterator]();
      canInterrupt = started.canInterrupt;
      reopening = started.reopening;
      leftOut = [];
      contextTokens = 0;
      latestContext = 0;
      // The window stays: the fresh session runs the same model on the same engine.
      limitPassed = undefined;
      officeMessageId = undefined;
      stoppingAtHardLimit = false;
      endedAtHardLimit = false;
      // What the ended session never took goes into the fresh one's first turn.
      bargeIns.sessionReplaced();
      bargeIns.turnStarted();
      return first;
    };
    return {
      threadId,
      move,
      get engine() {
        return engine;
      },
      model,
      get standInFor() {
        return standInFor;
      },
      nextTurn,
      contextTokens: () => contextTokens,
      contextLimitPassed: () => limitPassed,
      restart,
      switchTo,
      askedDecision: () => this.askedIn(threadId, began),
      send: async (text, why) => {
        await this.log(threadId, [{ kind: "failure", reason: why }]);
        session.send({ id: randomUUID(), text: withLeftOutServers(text, leftOut) }, "later");
        leftOut = [];
        turnBegan();
        bargeIns.turnStarted();
        return nextTurn();
      },
      interrupt: async () => {
        if (this.lives.phaseOf(threadId) !== "running" || sessionEnded) return;
        if (!canInterrupt) return endSession();
        await session.interrupt().catch(async (error: unknown) => {
          this.logger.warn(`Thread ${threadId}'s turn wasn't interrupted: ${messageOf(error)}`);
          await endSession();
        });
      },
      endSession,
      end: async (ending) => {
        await endSession();
        await this.change(threadId, (latest) =>
          endStageWork(latest, { ...ending, roleKey }, new Date()),
        );
      },
    };
  }

  /**
   * One reader for the session's whole life: what it reports of its Sub-agents and Processes is kept
   * as it comes, between turns and after the run's last turn too, and every other event waits for
   * the Stage's turn that reads it. `start` hears of its first event.
   */
  private read(
    session: EngineSession,
    followed: FollowedSession,
    start: SessionStartWatch,
  ): { readonly turnEvents: AsyncChannel<SessionEvent>; readonly finished: Promise<void> } {
    const turnEvents = new AsyncChannel<SessionEvent>();
    const following = this.subAgentsAndProcesses.follow(followed);
    const finished = (async () => {
      try {
        for await (const event of session.events) {
          start.spoke();
          await following.take(event);
          if (!BACKGROUND_EVENT_KINDS.has(event.kind)) turnEvents.push(event);
        }
        turnEvents.close();
      } catch (error) {
        start.failed(error);
        turnEvents.fail(error);
      } finally {
        start.ended();
        this.lives.sessionEnded(followed.threadId, session);
        await following.end();
      }
    })();
    return { turnEvents, finished };
  }

  /** Counts the turn on the Thread, which stays answering until the Stage ends. */
  private async turnEnded(
    threadId: string,
    session: EngineSession,
    engineId: EngineId,
    turn: Extract<SessionEvent, { kind: "turn-ended" }>,
  ): Promise<StageTurn> {
    const problem =
      turn.outcome === "completed"
        ? undefined
        : turn.errors.join(" ") ||
          (turn.outcome === "interrupted"
            ? "The turn was interrupted."
            : "The engine ended the turn.");
    const context = (await this.engine.reportsContext(engineId))
      ? await session.readContextUsage()
      : undefined;
    await this.change(threadId, (thread) =>
      endTurn(thread, {
        usage: turn.usage,
        contextTokens: context?.tokens ?? 0,
        contextWindow: context?.window,
        handingOver: false,
        turnFollows: true,
        endedAt: new Date(),
      }),
    );
    const { usedUpWindow } = turn;
    // The Stage runner holds the run; the line says why, as a notice (spec 2.4).
    if (usedUpWindow) {
      await this.log(threadId, [
        {
          kind: "usage-window-used-up",
          engineName: await this.engine.nameOf(engineId),
          window: usedUpWindow.window,
          resetsAt: usedUpWindow.resetsAt.toISOString(),
        },
      ]);
    }
    return {
      output: turn.output,
      problem,
      tokens: turn.usage,
      context: context && { tokens: context.tokens, window: context.window },
      ...(usedUpWindow && {
        usedUpWindow: { window: usedUpWindow.window, resetsAt: usedUpWindow.resetsAt },
      }),
    };
  }

  /** Removes the session's files in its engine's folder; a failure there only warns. */
  private async forgetEngineFiles({ id, engineId }: ThreadSession): Promise<void> {
    await this.engine.forgetSession(id, engineId).catch((error: unknown) => {
      this.logger.warn(`Session ${id}'s engine files stay: ${messageOf(error)}`);
    });
  }

  /**
   * A session that won't be resumed: its skills folder and its MCP servers' record go, and a
   * failure there only warns.
   */
  private async forget(sessionId: string): Promise<void> {
    await this.sessionSkills.forget(sessionId).catch((error: unknown) => {
      this.logger.warn(`Session ${sessionId}'s skills stay: ${messageOf(error)}`);
    });
    await this.sessionMcpServers.forget(sessionId).catch((error: unknown) => {
      this.logger.warn(`Session ${sessionId}'s MCP servers stay recorded: ${messageOf(error)}`);
    });
  }

  private async mark(
    threadId: string,
    messageIds: readonly string[],
    delivery: MessageDelivery,
  ): Promise<void> {
    await this.change(threadId, (thread) =>
      markDelivery(thread, { messageIds, delivery }, new Date()),
    );
  }

  /**
   * The Office's line `text` in a Stage Thread that the Task's next Stage couldn't start (spec
   * §2.4.5, "Restarting"), shown as a failure line.
   */
  async logNextStageNotStarted(threadId: string, text: string): Promise<void> {
    await this.log(threadId, [{ kind: "failure", reason: text }]);
  }

  private async log(threadId: string, drafts: readonly MessageDraft[]): Promise<void> {
    const at = new Date();
    const messages = drafts.map((draft): Message => ({ ...draft, id: randomUUID(), threadId, at }));
    await this.change(threadId, (thread) => logMessages(thread, messages, at));
  }

  /**
   * Moves the idle session of a held run's Stage Thread from the engine `from` to the Stand-in
   * Engine `standIn`, as the user chose (spec 5.4): carried over and recorded there, opening no
   * session on either engine, so the Stage's next run resumes it there. Refused while the Thread
   * is answering or its session isn't on `from`; a failed carry leaves the Thread on `from`.
   */
  async moveToStandIn(
    threadId: string,
    standIn: EngineModel,
    {
      from,
      ...why
    }: {
      readonly from: EngineId;
      readonly window: UsageWindowName;
      readonly resetsAt: Date;
    },
  ): Promise<void> {
    const thread = await this.repository.find(threadId);
    const failed = (cause: unknown) => new SwitchFailed(threadId, from, standIn.engineId, cause);
    if (!thread?.session) throw failed(new Error(`Thread ${threadId} has no session.`));
    if (thread.state === "answering" || this.lives.phaseOf(threadId) !== undefined) {
      throw failed(new Error("Its session is answering."));
    }
    if (thread.session.engineId !== from) {
      throw failed(new Error(`Its session runs on ${thread.session.engineId}, not ${from}.`));
    }
    try {
      await carrySessionToEngine(this.carrying, threadId, thread.session.id, {
        from,
        to: standIn.engineId,
        ...why,
      });
    } catch (error) {
      throw failed(error);
    }
  }

  /** What carries a session to a Stand-in Engine. */
  private get carrying(): SessionCarrying {
    return { engine: this.engine, change: (threadId, change) => this.change(threadId, change) };
  }

  private async change<Event extends DomainEvent>(
    threadId: string,
    change: (thread: Thread) => ThreadChange<Event> | undefined,
  ): Promise<Thread> {
    const { thread, event } = await this.repository.update(threadId, change);
    if (event) await this.events.publish(event);
    return thread;
  }
}

/**
 * Where a Stage's work goes on: its Thread, its person, the engine and model their session runs on
 * and their folder, since `began`.
 */
interface StageWorkPlace {
  readonly threadId: string;
  readonly roleKey: string;
  /** The person's name, as the service log names them. */
  readonly personName: string;
  readonly engine: EngineId;
  /** The cascade's engine `engine` stands in for; undefined when it is the cascade's. */
  readonly standInFor: SessionStandIn | undefined;
  /**
   * Read as the session opens: Stop must still reach a session whose engine was removed since,
   * as it finishes on the old engine (spec §5.4).
   */
  readonly canInterrupt: boolean;
  /** The session's context as the Stage's work begins: the Thread session's; 0 for a new one. */
  readonly contextTokens: number;
  /** The Stage's context limits; undefined for none. */
  readonly contextLimits: StageContextLimits | undefined;
  /** The session's model's window, as its last turn read it; undefined before its first. */
  readonly contextWindow: number | undefined;
  /** What resumes the session on a Stand-in Engine, as it was opened. */
  readonly reopening: Reopening;
  readonly model: string;
  readonly folder: string;
  /** Hides the Project's Secret variables in what the session writes into the Thread. */
  readonly mask: TextMask;
  readonly home: WorkHome;
  readonly began: Date;
  /** As a scheduled Office update lists the session's background Sub-agents. */
  readonly subAgentsLabel: string;
}

/**
 * What a Stage's session starts or continues with: the duties the person holds, which the Context
 * policy compares as its session goes on, the engine, the Context policy's move and the Brief.
 */
interface StageSessionDecision {
  readonly held: HeldDuties;
  readonly applying: StageEngine;
  /** The cascade's engine `applying` stands in for; undefined when it is the cascade's. */
  readonly standInFor: SessionStandIn | undefined;
  readonly move: ContextDecision;
  readonly brief: Brief;
  /** The Brief's and the instructions' template texts, loaded as the session was decided. */
  readonly prompts: PromptTexts;
}

/**
 * The engine and model a Stage's session runs on, and the effort the model and effort cascade gives
 * (null leaves it to the runtime); `gaveWay` names the model a level set that the engine doesn't
 * offer, which gave way to its default.
 */
interface StageEngine extends EngineModel {
  readonly effort: Effort | null;
  readonly gaveWay?: string;
}

/**
 * What a Stage's session is resumed with: its Thread, the Stage's request, its person and the effort
 * it works with.
 */
interface Reopening {
  readonly threadId: string;
  readonly request: WorkRequest;
  readonly person: SessionRole & Pick<SessionPerson, "officeInstructions">;
  readonly effort: Effort | null;
}

/**
 * A new session opened in a Stage Thread: what it starts with, whether its engine can interrupt a
 * turn, its opening's watch, the id of its first message, and what resumes it.
 */
interface StartedSession {
  readonly opened: EngineSession;
  readonly canInterrupt: boolean;
  readonly start: SessionStartWatch;
  readonly firstMessageId: string;
  readonly reopening: Reopening;
}

/** A session resumed, whether its engine can interrupt a turn, and the MCP servers left out. */
interface Reopened {
  readonly opened: EngineSession;
  readonly canInterrupt: boolean;
  readonly leftOut: readonly LeftOutMcpServer[];
}

/** A Stage's request with its work carrying the user's undelivered messages, if any. */
interface Carrying {
  readonly request: WorkRequest;
  /** The images those messages carried, which go with the work. */
  readonly images: readonly MessageImageContent[];
  readonly carried: (carrierId: string) => CarriedMessages | undefined;
}

/** What a Stage's turn never reads: Sub-agents' and Processes' own events. */
const BACKGROUND_EVENT_KINDS: ReadonlySet<SessionEvent["kind"]> = new Set([
  "sub-agent-started",
  "sub-agent-changed",
  "sub-agent-progress",
  "sub-agent-ended",
  "process-started",
  "process-output",
  "process-ended",
]);

/** Whose sessions `StageThreads` runs, as `LiveSessions` keeps them. */
const OWNER: SessionOwner = "stage-threads";

/**
 * What a Stage's engine calls carry (spec §5.2): ids on the span, which the `office.engine.call`
 * record reads, and only names on the metric. A Task in no Initiative carries `""`.
 */
export function stageThreadTelemetry(
  threadId: string,
  roleKey: string,
  request: Pick<
    StageThreadRequest,
    "taskId" | "initiativeId" | "stageName" | "stageRun" | "pipelineName" | "projectName"
  >,
): NonNullable<SessionSettings["telemetry"]> {
  return {
    span: {
      "office.task": request.taskId,
      "office.initiative": request.initiativeId ?? "",
      "office.thread": threadId,
      "office.role": roleKey,
      "office.stage": request.stageName,
      "office.stage.run": request.stageRun,
      "office.pipeline": request.pipelineName,
      "office.project": request.projectName,
    },
    metric: {
      "office.conversation.home": "task",
      "office.role": roleKey,
      "office.stage": request.stageName,
      "office.pipeline": request.pipelineName,
      "office.project": request.projectName,
    },
  };
}

/** What the engine calls of an Experiment's tries carry, in the terms of a Stage's. */
function experimentThreadTelemetry(
  threadId: string,
  roleKey: string,
  { experimentId }: Extract<WorkHome, { kind: "experiment" }>,
  projectName: string,
): NonNullable<SessionSettings["telemetry"]> {
  return {
    span: {
      "office.experiment": experimentId,
      "office.thread": threadId,
      "office.role": roleKey,
      "office.project": projectName,
    },
    metric: {
      "office.conversation.home": "experiment",
      "office.role": roleKey,
      "office.project": projectName,
    },
  };
}

function onTask<Request extends StageSessionRequest>({
  taskId,
  ...request
}: Request): Omit<Request, "taskId"> & { readonly home: WorkHome } {
  return { ...request, home: { kind: "task", taskId } };
}

function onExperiment(request: ExperimentThreadRequest): WorkRequest {
  const { experimentId, title, threadId, fresh, hardContextLimit, session } = request;
  const { editRefusal, ...settings } = session;
  return {
    home: { kind: "experiment", experimentId },
    projectId: request.projectId,
    projectName: request.projectName,
    roleKey: request.roleKey,
    stageName: title,
    initiativeId: undefined,
    stageRun: 0,
    pipelineName: "",
    effort: undefined,
    declared: fresh ? "fresh-for-try" : undefined,
    previousThreadId: threadId,
    carryMessagesSince: undefined,
    record: request.record,
    work: request.work,
    folder: request.folder,
    environment: request.environment,
    useProjectSkills: request.useProjectSkills,
    projectSkillsOff: request.projectSkillsOff,
    session: settings,
    engineStandIns: [],
    // One limit alone: its session starts fresh past the soft one only between two tries.
    contextLimits:
      hardContextLimit === undefined
        ? undefined
        : { soft: hardContextLimit, hard: hardContextLimit },
    experiment: {
      engineId: request.engineId,
      hardLimitMessage: request.hardLimitMessage,
      onTurnTokens: request.onTurnTokens,
      editRefusal,
    },
  };
}

/** Where the person works, after their name. */
function placeWords({ home, stageName }: Pick<WorkRequest, "home" | "stageName">): string {
  return home.kind === "task" ? `in the Stage ${stageName}` : `on the Experiment ${stageName}`;
}

const NO_MCP_SERVERS: Awaited<ReturnType<SessionMcpServers["rebuild"]>> = {
  servers: [],
  leftOut: [],
};

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * The Stage's list as its session is offered it: its Files space and Installed app tools
 * narrowed by the person's Authority (spec 2.3.1 › An Agent Stage's Office tools), and copy_to_worktree only where the
 * Stage's profile edits, as a copy writes a worktree file (spec 2.17 › Threads that write).
 */
function stageListTools(
  { officeTools, profile }: Pick<StageSessionSettings, "officeTools" | "profile">,
  authority: AuthorityInEffect,
): string[] {
  return withWorktreeTools(narrowedStageTools(officeTools, authority), {
    taskWorktree: true,
    edits: profile.edit,
  });
}

/**
 * The Project setup tools a Stage's session may add to its Stage's list: each only while its
 * person's Authority leaves it offered, never one the Authority doesn't give (spec 2.3.1, 6).
 */
function stageAuthorityTools(authority: AuthorityInEffect): string[] {
  const groupOf = new Map(
    STAGE_AUTHORITY_OFFICE_TOOLS.flatMap((name) => {
      const group = handWrittenGroupOf(name);
      return group === undefined ? [] : [[name, group] as const];
    }),
  );
  return offeredTools(STAGE_AUTHORITY_OFFICE_TOOLS, groupOf, authority);
}
