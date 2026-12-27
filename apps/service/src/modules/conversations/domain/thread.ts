import type { EngineId } from "../../engine/index.js";
import type { Decision } from "./decision.js";
import type { StageContextLimits } from "./stage-context-limits.js";

/**
 * Where a conversation lives (spec §2.4): a person's chat, a Task's conversation, an Initiative's,
 * where whoever shapes Initiatives shapes it with the user and whoever plans plans its Tasks, or an
 * Experiment's, where an Agent makes its tries and only The Office writes (spec §2.21).
 */
export type Home =
  | { readonly kind: "chat"; readonly roleKey: string }
  | { readonly kind: "task"; readonly taskId: string }
  | { readonly kind: "initiative"; readonly initiativeId: string }
  | { readonly kind: "experiment"; readonly experimentId: string };

/** Where the engine cascade is resolved for a session (spec §5.4), as `EngineCascade` takes it. */
export interface SessionCascadeLocation {
  readonly projectId?: string;
  readonly taskId?: string;
  readonly initiativeId?: string;
}

/**
 * Where a session in a Thread at `home` resolves the engine cascade: a Task's Threads (its Stage
 * Threads, its planning Thread and the Consultations on it) at the Task, whose Initiative's engine
 * override comes with it; an Initiative's shaping and planning Threads at the Initiative; a chat, a
 * Consultation there included, at no Task and no Initiative; an Experiment's Thread at its Project
 * alone. `projectId` is the Project it runs in.
 */
export function cascadeLocationOf(
  home: Home,
  projectId: string | undefined,
): SessionCascadeLocation {
  const project = projectId === undefined ? {} : { projectId };
  switch (home.kind) {
    case "task":
      return { ...project, taskId: home.taskId };
    case "initiative":
      return { ...project, initiativeId: home.initiativeId };
    case "chat":
    case "experiment":
      return project;
  }
}

/** Whether the person is answering in the Thread, or it waits for the user's next message. */
export type ThreadState = "waiting" | "answering";

/** A Thread's tokens over all its turns, split as the engine reports them. */
export interface TokenTotals {
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheCreation: number;
}

export const NO_TOKENS: TokenTotals = { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 };

export function addTokens(total: TokenTotals, turn: TokenTotals): TokenTotals {
  return {
    input: total.input + turn.input,
    output: total.output + turn.output,
    cacheRead: total.cacheRead + turn.cacheRead,
    cacheCreation: total.cacheCreation + turn.cacheCreation,
  };
}

/**
 * A person's own Thread on a Task, for asking them about it (spec §2.4): neither a Stage's nor a
 * Consultation's. The Planner's is the Planning Thread.
 */
export function isPersonsThread({ home, stageThread, consultation }: Thread): boolean {
  return home.kind === "task" && !stageThread && !consultation;
}

/**
 * A person's chat with the user (spec §2.4): every chat Thread but a Consultation sitting in a chat.
 * Its Decisions wait on the user inline in the chat, never under Needs you (spec §2.7).
 */
export function isPersonsChat({ home, consultation }: Thread): boolean {
  return home.kind === "chat" && !consultation;
}

/** The Thread an Agent makes an Experiment's tries in: the user reads it and never writes there. */
export function isExperimentThread({ home }: Pick<Thread, "home">): boolean {
  return home.kind === "experiment";
}

/** The Thread's tokens as the user sees them: its ended turns and the running turn's so far. */
export function tokensSoFar({ tokens, runningTurnTokens }: Thread): TokenTotals {
  return addTokens(tokens, runningTurnTokens);
}

/**
 * The engine session behind a Thread now. Only it can be resumed; starting fresh or handing off
 * replaces it, and the one before can't be resumed any more.
 */
export interface ThreadSession {
  /** The engine's session id, which a resume names. */
  readonly id: string;
  /** Whose session it is: a change of person is a hand-off (spec §2.5). */
  readonly roleKey: string;
  /** The Role card version it started with, which a resume runs with again. */
  readonly cardVersion: number;
  /** The Office instructions' version it started with, which a resume runs with again. */
  readonly officeInstructionsVersion: number;
  /** The engine it runs on, the only one that can resume it. */
  readonly engineId: EngineId;
  readonly startedAt: Date;
  /** When its last engine call ended, which tells whether the prompt cache is still warm. */
  readonly lastCallAt: Date | undefined;
  /** How large its context was after the last call. */
  readonly contextTokens: number;
  /**
   * Its model's context window, read with `contextTokens`; absent before the first reading and on
   * an engine that can't report its context.
   */
  readonly contextWindow?: number;
  /**
   * Its context after its first turn: the engine's own prompt and tools, the Brief and the first
   * exchange, which a fresh session takes too. Undefined until that turn ends.
   */
  readonly startContextTokens: number | undefined;
  /**
   * The context neared its limit and The Office asked for a Handover note: the session is never
   * resumed, and the Thread continues fresh (spec §2.5).
   */
  readonly full: boolean;
  /**
   * It started with changes allowed in its Caretaker Thread, reaching the workstation (spec §2.4):
   * switching them on or off never resumes it, as it runs under other rules.
   */
  readonly changesAllowed: boolean;
  /**
   * The duties its person held as it started, which decided their built-in tools and instructions:
   * once they hold others it is never resumed, so a moved duty reaches them from their next
   * session (spec §2.2). Undefined on sessions saved before duties, which it never decided.
   */
  readonly heldDuties?: readonly string[];
  /**
   * Set when it runs on a Stand-in Engine chosen at the Task's Start: the cascade's engine it stands
   * in for, by its id and name then, and why. Absent on the cascade's own engine.
   */
  readonly standInFor?: SessionStandIn;
}

/** The cascade's engine a session's Stand-in Engine runs for, and why it was chosen. */
export interface SessionStandIn {
  readonly engineId: EngineId;
  readonly engineName: string;
  readonly reason: string;
}

/** What the user chose for the Thread's next message: "Start fresh" or "Continue anyway". */
export type ContextOverride = "start-fresh" | "continue-anyway";

/**
 * What makes a Thread a Consultation (spec §2.4): a sub-thread where a Consultant, whose Role the
 * Thread's `roleKey` is, answers the Decision an Agent, or The Office, put to them. It is on the
 * asker's Task, or in the Consultant's own chat for a call made outside a Task. A Consultation may
 * call someone itself, so its asker's Thread may be a Consultation too.
 */
export interface Consultation {
  readonly decisionId: string;
  /** The Thread the Decision was asked in, which waits on it. */
  readonly askerThreadId: string;
  /** The Agent who asked, by the key of their Role; undefined when The Office did (spec §2.3). */
  readonly askerRoleKey: string | undefined;
}

/**
 * The Shelf tool a Thread was started by, with a question to its person (spec §2.19.1, "Asking a
 * person"): what is off limits to every tool is refused in it for good, whoever writes in it. A
 * Consultation called from such a Thread carries it too.
 */
export interface StartedByTool {
  readonly toolId: string;
  /** Its name and version as it asked. */
  readonly name: string;
  readonly version: number;
  /** The question it put, by its id in the tool's record. */
  readonly questionId: string;
  /** How the turn the question started ended; undefined while it runs. Nothing later changes it. */
  readonly ended?: ToolQuestionOutcome;
  /** The message the tool got as its answer, for a question that ended as answered. */
  readonly answerMessageId?: string;
  /** Set once a user wrote in the Thread: from then on it is theirs, but for what is off limits. */
  readonly userWrote?: true;
}

/** How a tool's question ends in its Thread; one the user declines opens no Thread. */
export type ToolQuestionOutcome = "answered" | "stopped" | "failed";

/** One continuous exchange in a home, one engine session underneath at a time. */
export interface Thread {
  readonly id: string;
  readonly home: Home;
  /** The person the user talks to in it, by the key of the Role they fill. */
  readonly roleKey: string;
  /** From its first message until the user renames it; undefined before any message. */
  readonly title: string | undefined;
  readonly state: ThreadState;
  /**
   * When the running turn began; undefined while the Thread waits, and for one already answering
   * before The Office kept it.
   */
  readonly answeringSince?: Date | undefined;
  /** Undefined until the person first answers in it. */
  readonly session: ThreadSession | undefined;
  /** For the next message only; undefined lets the Context policy choose. */
  readonly override: ContextOverride | undefined;
  /** The tokens of its ended turns, as the engine counted each turn. */
  readonly tokens: TokenTotals;
  /**
   * The running turn's tokens so far, counted from the person's messages as they come, so a long
   * turn shows live; the turn's own count replaces them as it ends. Budgets count `tokens` only.
   */
  readonly runningTurnTokens: TokenTotals;
  readonly startedAt: Date;
  /**
   * The Decisions the Thread waits on the user for, the first asked first: at most one in a Thread
   * on a Task, one per Task in an Initiative's planning Thread (spec §2.4).
   */
  readonly openDecisions: readonly Decision[];
  /**
   * A Stage Thread: an Agent works one of the Task's Stages in it, or makes an Experiment's tries,
   * and The Office, not the user, sends its messages.
   */
  readonly stageThread: boolean;
  /** Undefined unless this is a Consultation. */
  readonly consultation?: Consultation | undefined;
  /** Undefined unless a Shelf tool started it, or it is a Consultation called from such a Thread. */
  readonly startedByTool?: StartedByTool | undefined;
  /**
   * A Stage Thread's context limits as the Stage running or last run in it resolved them, before
   * its model's window caps them (spec §2.5); undefined for No limit, on an engine that doesn't
   * report its context, and outside a Stage Thread.
   */
  readonly stageContextLimits?: StageContextLimits | undefined;
}
