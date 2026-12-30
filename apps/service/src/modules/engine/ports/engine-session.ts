import type { UsageWindows } from "../domain/usage-windows.js";
import type { SessionEvent } from "./session-events.js";

/** A message to the Agent. */
export interface UserMessage {
  /** A UUID the caller chooses, which the turn that takes the message names. */
  readonly id: string;
  readonly text: string;
  /**
   * Set when the user sent a skill command ("/<skill> [input]"): the engine runs the skill, by the
   * name the session lists it as (`office:<name>`), with the input as its arguments, instead of
   * taking `text` as a message.
   */
  readonly skillCommand?: SkillCommand;
  /**
   * What the Agent reads before the skill command, in the turn that runs it: the Brief of a session
   * that starts on one, so it is never a turn of its own. Only with `skillCommand`.
   */
  readonly briefBefore?: string;
  /** The images the user sent with the message, which the engine gives the model with its text. */
  readonly images?: readonly MessageImageContent[];
}

/** The text a session's first message gives it its Brief in: before its skill command, or its own. */
export function briefTextOf({
  text,
  briefBefore,
}: Pick<UserMessage, "text" | "briefBefore">): string {
  return briefBefore ?? text;
}

/** `message` with the text it gives the Brief in changed by `change`, a skill command left as it is. */
export function withBriefText(
  message: UserMessage,
  change: (briefText: string) => string,
): UserMessage {
  return message.briefBefore === undefined
    ? { ...message, text: change(message.text) }
    : { ...message, briefBefore: change(message.briefBefore) };
}

/** An image of a user message, with its bytes. */
export interface MessageImageContent {
  /** The Attachment the image is kept as, which an engine whose model can't see pictures names. */
  readonly attachmentId: string;
  readonly name: string;
  /** One of `MESSAGE_IMAGE_MEDIA_TYPES`. */
  readonly mediaType: string;
  readonly content: Uint8Array;
}

/** A skill the user runs in the session, as Claude Code's slash commands run one. */
export interface SkillCommand {
  /** The name the session lists the skill as. */
  readonly skill: string;
  readonly input: string;
}

/**
 * When a message sent while a turn runs reaches the Agent (spec §5.4): `next` between tool calls
 * in the running turn (barge-in), `later` after the turn. Either starts a turn when none runs.
 */
export type MessagePriority = "next" | "later";

/** How full a session's context is, read from the engine without a model call. */
export interface ContextUsage {
  /** What the context holds now. */
  readonly tokens: number;
  /** As much as the model's context window takes. */
  readonly window: number;
}

/** A running session of an engine, behind one Thread. */
export interface EngineSession {
  readonly id: string;
  /**
   * Everything the session reports, for one reader. It finishes once the session has ended, and
   * throws when the session fails.
   */
  readonly events: AsyncIterable<SessionEvent>;
  send(message: UserMessage, priority: MessagePriority): void;
  /**
   * Stops the running turn now, a running command with it (Stop, spec §2.4); the turn ends
   * `interrupted` and the session waits for a message. Needs the `interrupt` capability.
   */
  interrupt(): Promise<void>;
  /** Undefined for an account without usage windows. Needs the `usageWindows` capability. */
  readUsageWindows(): Promise<UsageWindows | undefined>;
  /** How full the context is, read between turns. Needs the `contextUsage` capability. */
  readContextUsage(): Promise<ContextUsage>;
  /** Ends the session and every process it started; resolves once its events have finished. */
  end(): Promise<void>;
}
