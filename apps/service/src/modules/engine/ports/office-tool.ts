import type { z } from "zod";

/** The session's Office rules' decision on a command line: run it, or refuse it in these words. */
export type CommandJudgement =
  { readonly allowed: true } | { readonly allowed: false; readonly reason: string };

/** The session an Office tool is called from, so the tool can tell whose work it acts on. */
export interface OfficeToolCall {
  readonly sessionId: string;
  /**
   * A folder of the session's own that its Office rules let it read, for files a tool writes for
   * it to read, such as a command's output. It may not exist yet; it is removed with the session.
   */
  readonly outputFolder: string;
  /**
   * The session's Office rules' decision on `commandLine` as its own Bash call in its folder: its
   * profile, git, the container runtime and the secrets, and any hold on its calls, as the engine's
   * hook would decide it. For a tool that runs a command line the Agent wrote.
   */
  judgeCommand(commandLine: string): Promise<CommandJudgement>;
  /**
   * The user whose Allow once let this call run, when the ruling step held it for approval: the
   * tool records them beside the person on the change it makes.
   */
  readonly allowedBy?: OfficeToolUser;
  /**
   * The Consultant, by their Role's key, whose Allow once let this call run, when a Consultation
   * answered the held call instead of a user.
   */
  readonly allowedByConsultant?: string;
  /**
   * What the ruling step ruled this call on (`OfficeToolApproval.boundTo`): the tool works it out
   * again as it starts, and doesn't run when it isn't the same any more.
   */
  readonly ruledOn?: string;
}

/** A user as an Office tool's change records them: their id and their name as it was then. */
export interface OfficeToolUser {
  readonly userId: string;
  readonly name: string;
}

/** A picture an Office tool answers with, such as an image Attachment. */
export interface OfficeToolPicture {
  /** What the picture is called, for the words an engine answers in its place. */
  readonly name: string;
  /** One of the image types the model reads: PNG, JPEG, GIF or WebP. */
  readonly mediaType: string;
  readonly content: Uint8Array;
}

/**
 * What an Office tool answers the Agent: words, and pictures for the model to see. Each engine
 * adapter gives the pictures its own way, or says in words why it can't.
 */
export interface OfficeToolResult {
  readonly text: string;
  /** Whether the call failed; the Agent reads `text` either way. */
  readonly isError: boolean;
  readonly pictures?: readonly OfficeToolPicture[];
}

/** What the ruling step reads of an Office action's tool to rule a call (spec 5.4.1). */
export interface OfficeToolAuthority {
  /** The key of the Authority group that rules the tool, from the catalog the contracts hold. */
  readonly group: string;
  /**
   * The single tool whose setting rules a call on the person's own work instead of `group`, such
   * as Continue at a Gate on own work; undefined when `group` rules every call.
   */
  readonly onOwnWork?: string;
  /** Whether it is off limits to every Shelf tool (`OfficeAction.offLimitsToTools`). */
  readonly offLimitsToTools?: boolean;
  /** Whether only a Stage's own list offers it (`OfficeAction.stageOnly`). */
  readonly stageOnly?: true;
  /** What the action is called as the user reads it, such as "Start a Task". */
  readonly title: string;
  /** The subject a call with this input changes, so own work is told from others'. */
  subject(input: unknown): OfficeToolSubject;
  /**
   * The other subjects a call that names several changes too (`OfficeAction.otherSubjects`): the
   * call is on own work only when every one of them is. Left out, it changes `subject` alone.
   */
  otherSubjects?(input: unknown): readonly OfficeToolSubject[];
  /**
   * For a tool ruled by the group of the record it acts on, which only its input tells (a wait, by
   * the record that waits: spec 6 › Waits and Roadmaps): the group and subject this call is ruled
   * by in place of `group` and `subject`. Left out, or answering undefined, they rule it. It only
   * reads.
   */
  ruledAs?(input: unknown): Promise<OfficeToolRuledAs | undefined>;
  /**
   * The groups besides `group` that `ruledAs` may rule a call by: the tool is offered while any of
   * them, or `group`, isn't Never.
   */
  readonly alsoRuledBy?: readonly string[];
  /**
   * The tool's own refusal of a call, in the words the Agent reads, or undefined when it may go on.
   * The ruling step asks it before it runs or holds a call, so no approval is spent on a call refused
   * up front, and again on the repeat after Allow once. It only reads what the refusal needs, and
   * writes at most a record of its own refusal.
   */
  check?(input: unknown, call: OfficeToolCall): Promise<string | undefined>;
  /**
   * The refusal, in words, of a call whose setting on the Role card is Never, for a tool that says
   * so and records it. Left out, the Agent is told no such tool exists. It writes as `check` may.
   */
  whenNever?(input: unknown, call: OfficeToolCall): Promise<string>;
  /**
   * What an approval of this call covers, for a tool whose record has permissions of its own beside
   * the person's Authority (spec §2.18 › Approvals). Asked after `check`. It only reads.
   */
  approvalOf?(input: unknown, call: OfficeToolCall): Promise<OfficeToolApproval>;
  /**
   * Every Authority group the call touches, when more than `group` (a call that changes sections
   * ruled apart): the call is ruled by the strictest of them, Never, Proposal, Ask me, Consult,
   * Allowed in that order, and refused up front, naming it, when one is Never. It only reads.
   */
  groupsOf?(input: unknown): Promise<readonly string[]>;
  /**
   * For a tool ruled by a setting with a value in the work's places and one elsewhere (Write
   * files): where each place the call writes falls, its source and target for a move or a copy,
   * so the call is ruled by the stricter of them (spec §2.17 › The work's places). Left out, or
   * answering none, the call is ruled as elsewhere. It only reads.
   */
  placesOf?(input: unknown, call: OfficeToolCall): Promise<readonly OfficeToolPlace[]>;
  /**
   * What a call changes, one plain line each, as the approval card lists them; the call's input is
   * shown instead when the tool has none. It only reads, and names Secret variables by name only.
   */
  approvalLines?(input: unknown, call: OfficeToolCall): Promise<readonly string[]>;
}

/** What approving one call means, as the tool itself says it. */
export interface OfficeToolApproval {
  /**
   * Whether the call needs the user's own approval, whatever the Role card says: no other person
   * gives it, in a Consultation or for the user.
   */
  readonly usersAlone: boolean;
  /**
   * What the call is ruled on, besides its input, such as the exact command and its permission, in
   * canonical form: an approval counts only while it stays the same.
   */
  readonly boundTo: string;
  /** What the call does, completing "Allow Ada to …?". */
  readonly action: string;
  readonly subject: OfficeToolSubject & { readonly title: string };
  /** Why it is asked, in a sentence. */
  readonly why: string;
  /** What the approver sees of the call, a short line each. */
  readonly facts: readonly OfficeToolApprovalFact[];
  /** What could be lost by allowing it; the card then puts Deny first. */
  readonly warning?: string;
}

export interface OfficeToolApprovalFact {
  readonly label: string;
  /** As the user reads it on the card. */
  readonly value: string;
  /** As a person consulted on the call reads it, when Agents may not read all of `value`. */
  readonly valueForAgents?: string;
}

/** The group and the subject one call of a tool is ruled by (`OfficeToolAuthority.ruledAs`). */
export interface OfficeToolRuledAs {
  readonly group: string;
  readonly subject: OfficeToolSubject;
}

/** Where a Files space place a call writes falls: in the Thread's work's places, or elsewhere. */
export type OfficeToolPlace = "works-places" | "elsewhere";

/**
 * A call's input as every card, approval and Proposal shows it: each Secret value emptied, its name
 * kept, so the input still reads as the tool's own; `hasSecret` says whether the call gave one.
 */
export interface OfficeToolRedactedInput {
  readonly shown: Readonly<Record<string, unknown>>;
  readonly hasSecret: boolean;
}

/** The record a call changes, by its kind and id. */
export interface OfficeToolSubject {
  readonly kind: string;
  readonly id: string;
}

/** One field a call changes, as a card lists it (spec 5.4.1 › Office actions). */
export interface OfficeToolChangedField {
  readonly label: string;
  /** The value now; null when it has none, and always for a Secret value, which is named only. */
  readonly before: string | null;
  /** The value the call gives it; null as for `before`. */
  readonly after: string | null;
  /** A short value on a line, a long text shown as a diff, or a Secret value, by its name only. */
  readonly form: "short" | "long" | "secret";
}

/**
 * What a call of an Office action changes, read now: the record it acts on as the user reads it,
 * each field it changes, and the source of its fingerprint, which is every field its handler reads to
 * decide and writes (a move reads the Task's state too), so a change to any of them since the draft
 * is a change to the subject.
 */
export interface OfficeToolDraft {
  readonly subject: OfficeToolSubject & { readonly title: string };
  readonly fields: readonly OfficeToolChangedField[];
  readonly fingerprint: unknown;
}

/**
 * The user an Office tool's change is made for, and the person who proposed it, by their Role's key;
 * `proposalId` is the applied Proposal's own, for a tool that records which Proposal set what.
 */
export interface OfficeToolApplication {
  readonly user: OfficeToolUser;
  readonly proposedBy: string;
  readonly proposalId?: string;
}

/**
 * The tool area a session loads a tool with (spec 6 › Tool areas): the key of one of the Authority
 * catalog's areas, or Core. `app.module.test.ts` checks every registered tool names one.
 */
export type ToolArea = string;

/** The area of the tools every session loads: reading, Decisions, Memory, the Stage's own. */
export const CORE_AREA = "core";

/**
 * A tool The Office gives Agents, run in-process by the service (spec §5.4), such as opening a
 * Decision or writing a Handover note.
 */
export interface OfficeTool<Input extends z.ZodObject = z.ZodObject> {
  /** Unique among Office tools; what the Agent calls it by. */
  readonly name: string;
  /** What a session loads it with: its area, or Core. An Office action takes it from its declaration. */
  readonly area: ToolArea;
  /** What the Agent reads to decide when to call it. */
  readonly description: string;
  readonly input: Input;
  /**
   * For an Office action's tool, the group of the Authority that rules it and the subject a call
   * changes. Undefined for any other tool, which a session gets only by name and every call of
   * which runs.
   */
  readonly authority?: OfficeToolAuthority;
  run(input: z.output<Input>, call: OfficeToolCall): Promise<OfficeToolResult>;
  /**
   * For a tool whose input can hold a Secret value: the input without it (`OfficeToolRedactedInput`).
   * Left out, the input holds none. It only reads.
   */
  redact?(input: z.output<Input>): Promise<OfficeToolRedactedInput>;
  /**
   * For an Office action's tool that can be proposed: what a call with this input changes, as it
   * stands now. Left out, a call ruled Proposal is held as Ask me.
   */
  draft?(input: z.output<Input>): Promise<OfficeToolDraft>;
  /**
   * Carries out a call the user applied from a Proposal, as the one handler does for the user's own
   * click: in `application.user`'s name, with who proposed it kept. Present with `draft`.
   */
  applyFor?(input: z.output<Input>, application: OfficeToolApplication): Promise<OfficeToolResult>;
}
