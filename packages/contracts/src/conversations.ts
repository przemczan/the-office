import { z } from "zod";
import { proposedActionsSchema } from "./actions.js";
import { skillCommandSchema } from "./commands.js";
import { webEventSchema } from "./events.js";
import { messageImageSchema } from "./message-images.js";
import { openPageSchema } from "./open-page.js";
import { pageSchemaOf } from "./paging.js";
import { dutyKeySchema, roleCardSchema, savedRoleCardSchema } from "./people.js";
import { newProjectSchema, proposedProjectCommandsSchema } from "./projects.js";
import { proposedTestTargetsSchema } from "./test-targets.js";
import { pinnedVersionSchema } from "./skills.js";
import { stageContextLimitsSchema } from "./stage-context-limits.js";
import { officeAction } from "./office-actions.js";
import { routeSchema, stagePositionSchema, stageProblemSchema, stageSchema } from "./stages.js";
import { userRefSchema } from "./users.js";
import { prioritySchema } from "./work.js";

/** Where a conversation lives: a person's chat, by the Role's key, a Task's, an Initiative's or an Experiment's. */
export const homeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("chat"), roleKey: z.string() }),
  z.object({ kind: z.literal("task"), taskId: z.string() }),
  z.object({ kind: z.literal("initiative"), initiativeId: z.string() }),
  z.object({ kind: z.literal("experiment"), experimentId: z.string() }),
]);
export type Home = z.infer<typeof homeSchema>;

/** Whether the person is answering, or the Thread waits for the user's next message. */
export const threadStateSchema = z.enum(["waiting", "answering"]);
export type ThreadState = z.infer<typeof threadStateSchema>;

/** Tokens over all a Thread's turns, a Stage's runs or a day, split as the engine reports them. */
export const tokenTotalsSchema = z.object({
  input: z.number().int().nonnegative(),
  output: z.number().int().nonnegative(),
  cacheRead: z.number().int().nonnegative(),
  cacheCreation: z.number().int().nonnegative(),
});
export type TokenTotals = z.infer<typeof tokenTotalsSchema>;

/**
 * The tokens every count in The Office shows: input, output and cache writes. Cache reads are left
 * out: they cost about a tenth of input, yet are most of a long session's tokens (spec 2.7,
 * "Today's figures").
 */
export function countedTokens({ input, output, cacheCreation }: TokenTotals): number {
  return input + output + cacheCreation;
}

/** The Context policy's moves (spec §2.5). */
export const contextMoveSchema = z.enum(["resume", "fresh", "hand-off"]);
export type ContextMove = z.infer<typeof contextMoveSchema>;

/** Why the policy chose the move, which the Thread's label shows. */
export const contextReasonSchema = z.enum([
  "new-thread",
  "another-person",
  "cache-warm",
  "small-context",
  "cache-expired",
  "session-default",
  "your-choice",
  "stage-declared",
  "fresh-for-try",
  "context-full",
  "engine-changed",
  "changes-switched",
  "duties-changed",
]);
export type ContextReason = z.infer<typeof contextReasonSchema>;

/** "Start fresh" or "Continue anyway", for the next message only. */
export const contextOverrideSchema = z.enum(["start-fresh", "continue-anyway"]);
export type ContextOverride = z.infer<typeof contextOverrideSchema>;

/** What the Thread's next message does to its session, decided as the Thread is read. */
export const threadContextSchema = z.object({
  move: contextMoveSchema,
  reason: contextReasonSchema,
  cacheWarm: z.boolean(),
  /** When the warm cache goes cold, which the UI counts down to; null while it isn't warm. */
  cacheWarmUntil: z.iso.datetime().nullable(),
  contextTokens: z.number().int().nonnegative(),
  /**
   * The session's model's context window, read with `contextTokens`; null with no session, before
   * the first reading, and when the engine can't report its context.
   */
  contextWindow: z.number().int().positive().nullable(),
  /** False when the session's engine can't report its context, so it is never read. */
  contextReported: z.boolean(),
  /** The Brief's estimate when the move starts a session with one. */
  briefTokens: z.number().int().nonnegative().nullable(),
  /** What the user may choose instead, with its estimated tokens. */
  alternatives: z.array(
    z.object({ override: contextOverrideSchema, tokens: z.number().int().nonnegative() }),
  ),
  /** What the user chose for the next message, or null for the policy's choice. */
  override: contextOverrideSchema.nullable(),
});
export type ThreadContext = z.infer<typeof threadContextSchema>;

/** GET /threads/:id, and each of a home's Threads. */
export const threadSchema = z.object({
  id: z.uuid(),
  home: homeSchema,
  /** The person the user talks to in it, by the key of the Role they fill. */
  roleKey: z.string(),
  /** From its first message until the user renames it; null before any message. */
  title: z.string().nullable(),
  state: threadStateSchema,
  /** Its ended turns' tokens and the running turn's so far, which its end replaces. */
  tokens: tokenTotalsSchema,
  context: threadContextSchema,
  startedAt: z.iso.datetime(),
  /**
   * An Agent works one of the Task's Stages in it: while it is answering, a message lands at the
   * next safe point instead of waiting for the answer.
   */
  stageThread: z.boolean(),
  /**
   * A Stage Thread's context limits as its running Stage resolved them (spec §2.5), which its context
   * meter marks; null outside a Stage Thread, for a Stage set to No limit, and on an engine that
   * doesn't report its context. Capped by the model's window as the session works under them, so
   * not held to the steps Settings saves them by.
   */
  stageContextLimits: z
    .object({ soft: z.int().nonnegative(), hard: z.int().nonnegative() })
    .nullable(),
  /**
   * Set for a Consultation: the sub-thread where a Consultant answers the Decision an Agent put to
   * them. The Thread's `roleKey` is the Consultant; the asker is named here.
   */
  consultation: z
    .object({
      decisionId: z.uuid(),
      askerThreadId: z.uuid(),
      /** Null when The Office asked, as when a Stage failed (spec §2.3). */
      askerRoleKey: z.string().nullable(),
    })
    .nullable(),
  /**
   * Whether changes are allowed in it: the Caretaker reaches the whole workstation but secrets
   * (spec §2.4). Null for every Thread but the Caretaker's chat's, where there is no such switch.
   */
  changesAllowed: z.boolean().nullable(),
  /**
   * Set while Allow changes was switched on as the Caretaker answered: queued, it applies once the
   * answer ends (spec §2.4.1). Names who asked. Null, or left out by an earlier service, otherwise.
   */
  changesAllowedQueued: z.object({ by: userRefSchema.nullable() }).nullable().optional(),
  /**
   * The person has answered and the user hasn't seen it (spec §2.4). Null outside a chat, which
   * takes no part in the record of what the user has seen.
   */
  answered: z.boolean().nullable(),
  /**
   * The Shelf tool that started it with a question, or that started the Thread this Consultation was
   * called from (spec 2.19.1, "Asking a person"): what is off limits to every tool is refused in it
   * for good. Null for any other Thread.
   */
  startedByTool: z
    .object({
      toolId: z.uuid(),
      /** Its name and version as it asked. */
      name: z.string(),
      version: z.int().positive(),
      /** The message the tool got as its answer; null while none, and when its question ended otherwise. */
      answerMessageId: z.uuid().nullable(),
    })
    .nullable(),
  /** Its newest message's time, or when it started while it has none. Null outside a chat. */
  lastMovedAt: z.iso.datetime().nullable(),
  /**
   * Why a chat Thread can't be deleted yet (spec §2.4.1, "Deleting a chat Thread"): it is a
   * Consultation still waiting on the person, or the person's call to someone is still out. Null
   * when it can be, and outside a chat, whose Threads are never deleted.
   */
  deletionLock: z.enum(["open-consultation", "open-call"]).nullable(),
  /**
   * The skill commands the session that takes the next message offers: its library skills but
   * those an Office command's name takes. Empty in a Stage Thread, which takes no commands.
   */
  skillCommands: z.array(skillCommandSchema),
});
export type Thread = z.infer<typeof threadSchema>;

/** A Consultation on the Task, shown above the Consultant's Thread in their tab. */
export const tabConsultationSchema = z.object({
  threadId: z.uuid(),
  decisionId: z.uuid(),
  question: z.string(),
  /** The Consultant's answer, in words; null while the Consultation waits on them. */
  note: z.string().nullable(),
  answeredAt: z.iso.datetime().nullable(),
});
export type TabConsultation = z.infer<typeof tabConsultationSchema>;

/** One person's tab in a Task's conversation (spec §2.4). */
export const conversationTabSchema = z.object({
  roleKey: z.string(),
  /** Their one Thread on the Task; null until it is opened. */
  threadId: z.uuid().nullable(),
  /** Their Stage runs now: the tab has a live dot and leads to the Stage history. */
  stageRunning: z.boolean(),
  /** In the order answered; none for anyone who answered no Decision on the Task. */
  consultations: z.array(tabConsultationSchema),
  /**
   * On the Planner's tab while the Task is planned in its Initiative's planning Thread, which counts
   * as its planning Thread: the tab links to it, and no Thread of the Planner's opens on the Task.
   */
  planningThreadElsewhere: z.object({ initiativeId: z.uuid(), threadId: z.uuid() }).nullable(),
});
export type ConversationTab = z.infer<typeof conversationTabSchema>;

/**
 * GET /tasks/:taskId/conversation: the Planner, then each person who ran an Agent Stage in the
 * order they first worked, then each Consultant who answered a Decision on the Task.
 */
export const taskConversationSchema = z.object({ tabs: z.array(conversationTabSchema) });
export type TaskConversation = z.infer<typeof taskConversationSchema>;

/** GET /tasks/:taskId/conversation/:roleKey/brief: what a tab with no Thread would start on. */
export const firstBriefSchema = z.object({ tokens: z.number().int().nonnegative() });
export type FirstBrief = z.infer<typeof firstBriefSchema>;

/**
 * GET /tasks/:taskId/threads, GET /initiatives/:initiativeId/threads and
 * GET /experiments/:experimentId/threads: the newest started first.
 */
export const threadListSchema = z.array(threadSchema);

/**
 * A Thread as a list's row shows it: its context's move without the Brief, which only the Thread's
 * own reading (`threadSchema`) estimates, so a list builds no Brief.
 */
export const threadSummarySchema = threadSchema
  .pick({
    id: true,
    home: true,
    roleKey: true,
    title: true,
    state: true,
    tokens: true,
    startedAt: true,
    consultation: true,
    startedByTool: true,
    answered: true,
    lastMovedAt: true,
    deletionLock: true,
  })
  .extend({
    context: threadContextSchema.pick({
      move: true,
      reason: true,
      cacheWarm: true,
      cacheWarmUntil: true,
      contextTokens: true,
    }),
  });
export type ThreadSummary = z.infer<typeof threadSummarySchema>;

/** GET /chats/:roleKey/threads?after=: a page of the person's chat, the newest started first. */
export const chatThreadPageSchema = pageSchemaOf(threadSummarySchema);
export type ChatThreadPage = z.infer<typeof chatThreadPageSchema>;

/** A person's Thread on a Task, named with its Task and that Task's Project. */
export const taskThreadSummarySchema = threadSummarySchema.extend({
  task: z.object({ id: z.string(), title: z.string(), projectId: z.string() }),
});
export type TaskThreadSummary = z.infer<typeof taskThreadSummarySchema>;

/** GET /roles/:roleKey/task-threads?after=: a page of the person's Threads on Tasks, newest first. */
export const taskThreadPageSchema = pageSchemaOf(taskThreadSummarySchema);
export type TaskThreadPage = z.infer<typeof taskThreadPageSchema>;

/** PUT /threads/:id/seen: the newest message of the chat Thread the web has shown. */
export const threadSeenSchema = z.object({ messageId: z.uuid() });
export type ThreadSeen = z.infer<typeof threadSeenSchema>;

/**
 * POST /threads/:id/stop: stops the person answering in the Thread now (spec §2.4.5, "Stop in a
 * person's Thread"). `stopped` is false when they weren't answering, which changes nothing;
 * `sessionEnded` is true on an engine that can't interrupt, where the session ends instead.
 */
export const threadStopSchema = z.object({ stopped: z.boolean(), sessionEnded: z.boolean() });
export type ThreadStop = z.infer<typeof threadStopSchema>;

/** POST /chats/:roleKey/threads/delete: the chat Threads to delete, all or nothing. */
export const chatThreadsDeletionSchema = z.object({ threadIds: z.array(z.uuid()).min(1).max(200) });
export type ChatThreadsDeletion = z.infer<typeof chatThreadsDeletionSchema>;

/**
 * GET /chats/activity: where each person's chat stands (spec §2.4); someone with no Threads isn't
 * listed.
 */
export const chatActivitySchema = z.array(
  z.object({
    roleKey: z.string(),
    /** In any of their chat's Threads. */
    answering: z.boolean(),
    /** The Threads whose answer the user hasn't seen, the newest answer first. */
    answered: z.array(z.object({ threadId: z.uuid(), at: z.iso.datetime() })),
    lastMovedAt: z.iso.datetime(),
  }),
);
export type ChatActivity = z.infer<typeof chatActivitySchema>;

/**
 * GET /people-working: who is working on each Task right now, by the keys of their Roles, each
 * once; a Task with nobody working isn't listed.
 */
export const peopleWorkingSchema = z.array(
  z.object({ taskId: z.uuid(), roleKeys: z.array(z.string()) }),
);
export type PeopleWorking = z.infer<typeof peopleWorkingSchema>;

/**
 * POST /threads/:id/messages: the user's message, which the person answers; `handoverNoteFrom`
 * when it is the Handover note a Link card gave them, by its writer's Role key; `openPage` when it
 * was sent from the chat drawer beside a record's page.
 */
export const newMessageSchema = z.object({
  text: z.string(),
  handoverNoteFrom: z.string().min(1).optional(),
  openPage: openPageSchema.optional(),
  /** The images it carries, by the Attachment ids POST /threads/:id/images answered. */
  images: z.array(z.uuid()).optional(),
});
export type NewMessage = z.infer<typeof newMessageSchema>;

/** PUT /threads/:id/context-override: null goes back to the policy's choice. */
export const contextOverrideChoiceSchema = z.object({ override: contextOverrideSchema.nullable() });
export type ContextOverrideChoice = z.infer<typeof contextOverrideChoiceSchema>;

/** PUT /threads/:id/title */
export const threadTitleSchema = z.object({ title: z.string() });
export type ThreadTitle = z.infer<typeof threadTitleSchema>;

/**
 * GET /fire-alarm/lifts, and what PUT and DELETE /fire-alarm/lifts/:threadId answer (spec §2.8):
 * the Threads whose Agent may act while the fire alarm is on; none while it is off.
 */
export const fireAlarmLiftsSchema = z.object({ threadIds: z.array(z.uuid()) });
export type FireAlarmLifts = z.infer<typeof fireAlarmLiftsSchema>;

/**
 * The Office tool an Agent opens a Decision with. Its tool activity line is hidden in the web,
 * since the Decision's card shows the call.
 */
export const OPEN_DECISION_TOOL = "open_decision";

/**
 * The Office tool an Agent consults a person with. It opens a Decision as `open_decision` does, so
 * its tool activity line is hidden in the web too.
 */
export const CONSULT_TOOL = "consult";

/**
 * The Office tool a Consultant gives their answer with in a Consultation. It answers the Decision
 * the asking Agent waits on, which the Decision's card shows.
 */
export const ANSWER_CONSULTATION_TOOL = "answer_consultation";

/**
 * The Office tool a person answers a Decision waiting on the user with, for the user, when the user
 * asks them to in a Thread of the person's own. Its activity line shows in that Thread, where the
 * Decision has no card.
 */
export const ANSWER_DECISION_TOOL = "answer_decision";

/**
 * The Office tool an Agent in a Stage proposes a Bug Task with: it opens a bug-task Decision on the
 * Agent's own Task, so its tool activity line is hidden in the web, as the Decision's card shows it.
 */
export const PROPOSE_BUG_TASK_TOOL = "propose_bug_task";

/** The Office tools whose calls the Decision card shows, so the web hides their activity lines. */
export const DECISION_TOOLS: readonly string[] = [
  OPEN_DECISION_TOOL,
  CONSULT_TOOL,
  ANSWER_CONSULTATION_TOOL,
  PROPOSE_BUG_TASK_TOOL,
];

/**
 * A bug-task Decision's one choice, by its index in its options: "Create the Bug Task", sent with
 * the form's fields as edited, "Don't create it", or "Fix now", which creates no Task and has the
 * Agent fix the issue within its own Task (offered only by a Decision whose options name it).
 */
export const BUG_TASK_CREATE_OPTION = 0;
export const BUG_TASK_DONT_CREATE_OPTION = 1;
export const BUG_TASK_FIX_NOW_OPTION = 2;

/**
 * The Bug Task an Agent proposes in a bug-task Decision, as the card's form starts from: its title,
 * Description, why it is a Task of its own, its Project (the Agent's Task's unless the Agent named
 * another) and the Task whose work caused it, null for none.
 */
export const proposedBugTaskSchema = z.object({
  title: z.string(),
  description: z.string(),
  why: z.string(),
  projectId: z.string(),
  causedBy: z.string().nullable(),
});
export type ProposedBugTask = z.infer<typeof proposedBugTaskSchema>;

/**
 * The Bug Task's fields as "Create the Bug Task" sends them, edited on the card: the whole form;
 * `causedBy` null or left out for none. Left out of the answer, the proposal is created as it is.
 */
export const bugTaskFieldsSchema = z.object({
  title: z.string(),
  description: z.string(),
  projectId: z.string(),
  causedBy: z.string().nullable().optional(),
});
export type BugTaskFields = z.infer<typeof bugTaskFieldsSchema>;

/**
 * One question of a Decision's form (spec §2.4): a choice, its options with the recommended one, by
 * its index, and why; a choice of several, its options with every recommended one, by their indexes
 * in order, and why; or an open question, answered in words, `why` saying why a request asks it.
 */
export const decisionQuestionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("choice"),
    question: z.string(),
    options: z.array(z.string()),
    recommendation: z.object({ option: z.number().int().nonnegative(), reason: z.string() }),
  }),
  z.object({
    kind: z.literal("choice-of-several"),
    question: z.string(),
    options: z.array(z.string()),
    recommendation: z.object({
      options: z.array(z.number().int().nonnegative()),
      reason: z.string(),
    }),
  }),
  z.object({ kind: z.literal("open"), question: z.string(), why: z.string().optional() }),
]);
export type DecisionQuestion = z.infer<typeof decisionQuestionSchema>;

/**
 * The answer to one question: an option of a choice, by its index; the options of a choice of
 * several, by their indexes in order, one or more; or words, which answer an open question or a
 * choice with no option picked; each with an optional comment.
 */
export const questionAnswerSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("option"),
    option: z.number().int().nonnegative(),
    comment: z.string().optional(),
  }),
  z.object({
    kind: z.literal("options"),
    options: z.array(z.number().int().nonnegative()),
    comment: z.string().optional(),
  }),
  z.object({ kind: z.literal("words"), text: z.string(), comment: z.string().optional() }),
]);
export type QuestionAnswer = z.infer<typeof questionAnswerSchema>;

/**
 * How a Decision is sent, the body of POST /decisions/:id/answer: Submit, an answer to every
 * question in order with an optional general comment; Ask me again, the general comment alone; or
 * Dismiss, closing it unanswered with the general comment alone, which its asker learns of with the
 * user's next message in the Thread.
 */
export const decisionFormAnswerSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("submitted"),
    answers: z.array(questionAnswerSchema),
    generalComment: z.string().optional(),
    /**
     * A bug-task Decision's form, with "Create the Bug Task": the fields as edited; as answered, the
     * fields the Task was created with.
     */
    bugTask: bugTaskFieldsSchema.optional(),
    /** As answered, the Bug Task "Create the Bug Task" created; ignored in a request. */
    createdTaskId: z.string().optional(),
  }),
  z.object({ kind: z.literal("asked-again"), generalComment: z.string().optional() }),
  z.object({ kind: z.literal("dismissed"), generalComment: z.string().optional() }),
]);
export type DecisionFormAnswer = z.infer<typeof decisionFormAnswerSchema>;

/**
 * The person who answered a Decision for the user, when the user asked them to: by the key of their
 * Role, the Thread the user asked them in, and the user who wrote the latest message there, as the
 * one who asked; `user` null when none is named (an answer from before users existed).
 */
export const atUsersRequestSchema = z.object({
  roleKey: z.string(),
  threadId: z.uuid(),
  user: userRefSchema.nullable(),
});
export type AtUsersRequest = z.infer<typeof atUsersRequestSchema>;

/**
 * One field a call of an Office action changes, as a card lists it: its label, its value before and
 * after (null when it has none, and for a Secret value, which is named only), and how it reads: a
 * short value on a line, a long text as a diff, or a Secret value by its name.
 */
export const changedFieldSchema = z.object({
  label: z.string(),
  before: z.string().nullable(),
  after: z.string().nullable(),
  form: z.enum(["short", "long", "secret"]),
});
export type ChangedField = z.infer<typeof changedFieldSchema>;

/** The record an Office action's Proposal changes: its kind, id and title as the user reads it. */
export const officeActionSubjectSchema = z.object({
  kind: z.string(),
  id: z.string(),
  title: z.string(),
});
export type OfficeActionProposalSubject = z.infer<typeof officeActionSubjectSchema>;

/**
 * A held call as its approval card shows it in words: the action as the user reads it (such as
 * "Start a Task"), what it does when known, the record it acts on, and its input with Secret
 * values by name only, and the call as the Agent sent it, by the tool's own name, its Secret values
 * by name only too.
 */
export const heldCallSchema = z.object({
  action: z.string(),
  description: z.string().nullable(),
  subject: officeActionSubjectSchema.nullable(),
  input: z.unknown(),
  callAsSent: z.unknown(),
  /** What the approver sees of the call beside its input, such as the exact command it runs. */
  facts: z.array(z.object({ label: z.string(), value: z.string() })),
  /** What could be lost by allowing it; the card then puts Deny first. Null for none. */
  warning: z.string().nullable(),
});
export type HeldCall = z.infer<typeof heldCallSchema>;

/**
 * What a Decision asks (spec §2.2, §2.4): a form of one or more questions, approval of a call past a
 * Hard switch, a request, asking a person to do something: a form of one open question, or a Bug
 * Task an Agent proposes in a Stage, whose `bugTask` the card's form edits: one choice, "Create the
 * Bug Task" (`BUG_TASK_CREATE_OPTION`, sent with the form's `bugTask`), "Don't create it" or "Fix
 * now" (`BUG_TASK_FIX_NOW_OPTION`), or Ask me again; never Dismiss.
 */
export const decisionKindSchema = z.enum(["form", "approval", "request", "bug-task"]);
export type DecisionKind = z.infer<typeof decisionKindSchema>;

/** Why a Decision was closed unanswered: its Task was dropped, or its Initiative ended. */
export const decisionClosedBecauseSchema = z.enum(["task-dropped", "initiative-ended"]);
export type DecisionClosedBecause = z.infer<typeof decisionClosedBecauseSchema>;

/**
 * A question an Agent puts to the user in the Thread it works in on a Task or in an Initiative's
 * shaping or planning Thread (on no Task, or on one of its Tasks), or The Office does
 * about a Task's Pipeline (a Stage that failed with no retries left, the Definition of Done not
 * met), or a call a person puts to another from a chat, shown there as a card. POST
 * /decisions/:id/answer takes a `decisionFormAnswerSchema`.
 */
export const decisionSchema = z.object({
  id: z.uuid(),
  threadId: z.uuid(),
  /** Whether it was asked in a Stage Thread, where the Pipeline waits on its answer: no Dismiss. */
  inStageThread: z.boolean(),
  kind: decisionKindSchema,
  /**
   * Null for a call made from a chat, and for one about an Initiative as a whole in its shaping
   * or planning Thread, which are on no Task.
   */
  taskId: z.string().nullable(),
  /** Who asked, by the key of the Role they fill; null when The Office asked. */
  roleKey: z.string().nullable(),
  /** What the user needs to know to decide, as the Agent found it; a bug-task's, the Agent's why. */
  context: z.string(),
  /** The Bug Task a bug-task Decision proposes, as proposed; absent on every other kind. */
  bugTask: proposedBugTaskSchema.optional(),
  /** One or more, in the order asked. */
  questions: z.array(decisionQuestionSchema),
  /**
   * For an approval of a call of an Office action, each field it changes, before and after; null
   * for any other Decision, and for an approval kept before it listed them.
   */
  fields: z.array(changedFieldSchema).nullable(),
  /**
   * For an approval of a held call, the call in words; null for any other Decision, and for an
   * approval kept before it had one.
   */
  heldCall: heldCallSchema.nullable(),
  /**
   * The Task's Attachments it is about, of any kind, by their ids. One removed since no longer shows
   * among the Task's, while the id stays here.
   */
  attachmentIds: z.array(z.string()),
  askedAt: z.iso.datetime(),
  /**
   * The Consultant it waits on, by the key of their Role, in a Consultation; null while it waits on
   * the user.
   */
  putTo: z.string().nullable(),
  /** The Consultants who passed an approval on, by the key of their Role, the first one first. */
  passedOn: z.array(
    z.object({
      roleKey: z.string(),
      reason: z.string(),
      passedOnAt: z.iso.datetime(),
      /** The critical category it was passed on to the user for, in Auto mode; null otherwise. */
      critical: z.object({ key: z.string(), words: z.string() }).nullable(),
    }),
  ),
  /**
   * How it was routed when its Task was in Auto mode (spec §2.1.5): the topic, whose duty it went
   * to (absent when nobody could answer, so it waits on the user) and who was passed over, by the
   * key of their Role; null when it wasn't routed.
   */
  autoMode: z
    .object({
      topic: z.string(),
      topicWords: z.string(),
      duty: z.string().nullable(),
      fellBack: z.boolean(),
      passedOver: z.array(z.object({ roleKey: z.string(), why: z.string() })),
    })
    .nullable(),
  /** Null while it waits on the user or the Consultant, and once closed unanswered. */
  formAnswer: decisionFormAnswerSchema.nullable(),
  answeredAt: z.iso.datetime().nullable(),
  /**
   * When it was closed unanswered, as its Task was dropped or, for one on no Task in an
   * Initiative's Thread, its Initiative ended; null otherwise.
   */
  closedAt: z.iso.datetime().nullable(),
  /** Why it was closed unanswered; null while it isn't closed. */
  closedBecause: decisionClosedBecauseSchema.nullable(),
  /**
   * The user who answered it themselves, any user, as Decisions are shared; null while it is open,
   * when someone else answered, and on an answer from before users existed.
   */
  answeredByUser: userRefSchema.nullable(),
  /** The Consultant who answered, by the key of their Role; null when the user did. */
  answeredBy: z.string().nullable(),
  /** The person who answered for the user, at their request; null when nobody did. */
  atUsersRequest: atUsersRequestSchema.nullable(),
  /**
   * The Office answered a call made from a chat that fell back to the user, telling the caller to
   * ask them, as a chat has no Needs you.
   */
  answeredByTheOffice: z.boolean(),
});
export type Decision = z.infer<typeof decisionSchema>;

/**
 * GET /decisions/open: every Decision waiting on the user, the first asked first. GET
 * /tasks/:taskId/decisions/unanswered: the Task's nobody has answered, those put to a Consultant too.
 */
export const decisionListSchema = z.array(decisionSchema);

/**
 * The Office tool the Office Manager drafts a Proposal of a Role with. Its tool activity line is
 * hidden in the web, since the Proposal's card shows the call.
 */
export const PROPOSE_ROLE_TOOL = "propose_role";

/** The Office tool the Office Manager drafts a Proposal of an Office setting with, hidden alike. */
export const PROPOSE_OFFICE_SETTING_TOOL = "propose_office_setting";

/** The Office tool the Caretaker drafts the set-up of The Office with, hidden alike. */
export const PROPOSE_OFFICE_SETUP_TOOL = "propose_office_setup";

/** The Office tool the Office Manager posts a Link card with, hidden alike behind the card. */
export const POST_LINK_CARD_TOOL = "post_link_card";

/** The Office tool a chat captures an Idea with, hidden alike behind the Idea's card. */
export const CAPTURE_IDEA_TOOL = "capture_idea";

/** The Office tool the Office Manager shows the Office status with, hidden alike behind its card. */
export const SHOW_OFFICE_STATUS_TOOL = "show_office_status";

/**
 * The retired Office tool that drafted a Proposal of a Project's commands, which
 * `change_project_settings` replaces; a Thread that holds its call keeps it hidden behind the card.
 */
export const PROPOSE_PROJECT_COMMANDS_TOOL = "propose_project_commands";

/**
 * The retired Office tool that drafted a Proposal of a Project's test targets, which
 * `change_project_settings` replaces; a Thread that holds its call keeps it hidden behind the card.
 */
export const PROPOSE_TEST_TARGETS_TOOL = "propose_test_targets";

/**
 * The retired Office tool that drafted a Proposal of a Project's Actions, which
 * `change_project_settings` replaces; a Thread that holds its call keeps it hidden behind the card.
 */
export const PROPOSE_ACTIONS_TOOL = "propose_actions";

/**
 * The retired Office tool that drafted a Proposal of a library Pipeline's Stages, which
 * `add_library_pipeline` and `change_library_pipeline` replace; a Thread that holds its call keeps it
 * hidden behind the card.
 */
export const PROPOSE_LIBRARY_PIPELINE_TOOL = "propose_library_pipeline";

/**
 * The retired Office tool that drafted a Proposal of a Project Pipeline, which
 * `create_project_pipeline` and `change_project_pipeline` replace; hidden alike.
 */
export const PROPOSE_PROJECT_PIPELINE_TOOL = "propose_project_pipeline";

/**
 * The retired Office tool that drafted a Proposal of a Stage template's Stage, which
 * `add_stage_template` and `change_stage_template` replace; hidden alike.
 */
export const PROPOSE_STAGE_TEMPLATE_TOOL = "propose_stage_template";

/** The Office tool Devops drafts a Project to onboard with, hidden alike behind its card. */
export const PROPOSE_PROJECT_TOOL = "propose_project";

/** The retired Office tool that drafted installing a skill from a Source, which `install_skill` replaces; hidden alike. */
export const PROPOSE_SKILL_INSTALL_TOOL = "propose_skill_install";

/** The retired Office tool that drafted an installed skill's update, which `update_skill` replaces; hidden alike. */
export const PROPOSE_SKILL_UPDATE_TOOL = "propose_skill_update";

/** The retired Office tool that drafted a written skill, which `write_skill` replaces; hidden alike. */
export const PROPOSE_SKILL_TOOL = "propose_skill";

/** The retired Office tool that drafted a prompt template's new text, which `save_prompt_template` replaces; hidden alike. */
export const PROPOSE_PROMPT_TEMPLATE_TOOL = "propose_prompt_template";

/** The retired Office tool that drafted a prompt template's reset, which `reset_prompt_template` replaces; hidden alike. */
export const PROPOSE_PROMPT_TEMPLATE_RESET_TOOL = "propose_prompt_template_reset";

/** The fields of a Role card a change rewrites, each one whole; skills aren't among them. */
const roleCardFieldsSchema = roleCardSchema.omit({ skills: true }).partial();

/**
 * What a Proposal of a Project Pipeline gives it: its name, description and whole flow, and for a
 * new one `copyOf`, the Pipeline it is copied from by id. A Proposal drafted before Project
 * Pipelines held their own flow doesn't read, so applying it is refused.
 */
export const projectPipelineFieldsSchema = z.object({
  name: z.string(),
  description: z.string(),
  stages: z.array(stageSchema),
  /** Where End stands on the canvas; absent, right of the right-most Stage. */
  endPosition: stagePositionSchema.optional(),
  copyOf: z.string().optional(),
});
export type ProjectPipelineFields = z.infer<typeof projectPipelineFieldsSchema>;

/**
 * What a Proposal of a Pipeline does to its routes (spec §2.3, "Agents propose route and condition
 * changes"): each Stage whose routes change, in the proposed order, with its routes as they were and
 * as proposed; a new Stage's `from` and a removed one's `to` are empty. `check` is the check's
 * located answer when it was drafted, warnings only, as a problem refuses the draft.
 */
export const proposedRoutesSchema = z.object({
  stages: z.array(
    z.object({
      stageKey: z.string(),
      stageName: z.string(),
      from: z.array(routeSchema),
      to: z.array(routeSchema),
    }),
  ),
  check: z.array(stageProblemSchema),
});
export type ProposedRoutes = z.infer<typeof proposedRoutesSchema>;

/** Duties by key, each to the key of the Role holding it, or null for none; only those named. */
export const dutyHoldersSchema = z.partialRecord(dutyKeySchema, z.string().nullable());
export type DutyHolders = z.infer<typeof dutyHoldersSchema>;

/**
 * A feature switch Devops proposes for a Project to onboard (spec §2.1.1, "Feature switches"): on
 * or off, with why it judged so from the repository. Run environment isn't one: it is asked apart.
 */
export const proposedFeatureSwitchSchema = z.object({
  feature: z.enum(["connected-devices", "test-targets", "github-issues"]),
  on: z.boolean(),
  reason: z.string(),
});
export type ProposedFeatureSwitch = z.infer<typeof proposedFeatureSwitchSchema>;

/** What a Proposal changes, by kind; the module that owns each kind applies it. */
export const proposedChangeSchema = z.discriminatedUnion("kind", [
  /** A new Role, hired from scratch on this card (with its skills) when the user applies it. */
  z.object({
    kind: z.literal("hire"),
    card: savedRoleCardSchema,
    /** The Role the person was hired into; null until the user applied it. */
    roleKey: z.string().nullable(),
  }),
  /** A person hired into a preset's Role (`roleKey`, the preset's key) under `name`. */
  z.object({ kind: z.literal("hire-from-preset"), roleKey: z.string(), name: z.string() }),
  /**
   * A change to a hired Role's card: the fields it rewrites as the card had them when drafted, and
   * as proposed. Applying rewrites only those fields on the card as it is then.
   */
  z.object({
    kind: z.literal("change"),
    roleKey: z.string(),
    from: roleCardFieldsSchema,
    to: roleCardFieldsSchema,
  }),
  /** A new Office-wide limit (`to`), and the limit when drafted (`from`); Work applies it. */
  z.object({ kind: z.literal("office-wide-limit"), from: z.number(), to: z.number() }),
  /** A new size threshold, in tokens, and the threshold when drafted. */
  z.object({ kind: z.literal("size-threshold"), from: z.number(), to: z.number() }),
  /** New Office instructions, whole, and the text when drafted; `to` empty would empty them. */
  z.object({ kind: z.literal("office-instructions"), from: z.string(), to: z.string() }),
  /**
   * New holders for some duties, each a hired Role's key or null for none, and their holders when
   * drafted; both name only the duties that change. Applying changes them all or none.
   */
  z.object({ kind: z.literal("duties"), from: dutyHoldersSchema, to: dutyHoldersSchema }),
  /**
   * A new text for a prompt template (`key`, named `name`), whole, and its text when drafted, the
   * saved one or the default (`from`); `to` null resets it to its default. Prompt templates applies it.
   */
  z.object({
    kind: z.literal("prompt-template"),
    key: z.string(),
    name: z.string(),
    from: z.string(),
    to: z.string().nullable(),
  }),
  /**
   * The Caretaker's set-up of The Office: people to hire, from presets or from scratch, and the
   * duties that go to another Role, each with the Role key it named when drafted (`from`); `to` may
   * name a Role one of the hires fills. Applied all or none; `hiredKeys` is null until then.
   */
  z.object({
    kind: z.literal("office-setup"),
    hires: z.array(
      z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("hire-from-preset"), roleKey: z.string(), name: z.string() }),
        /** `roleKey` is the key the card's title makes, which a duty of the same set-up names. */
        z.object({ kind: z.literal("hire"), card: savedRoleCardSchema, roleKey: z.string() }),
      ]),
    ),
    duties: z.array(
      z.object({ duty: dutyKeySchema, from: z.string().nullable(), to: z.string().nullable() }),
    ),
    hiredKeys: z.array(z.string()).nullable(),
  }),
  /** A change whoever shapes Initiatives wants to an active Initiative; Work applies it. */
  z.object({
    kind: z.literal("initiative"),
    initiativeId: z.uuid(),
    edit: z.discriminatedUnion("kind", [
      /** Its new outcome, whole. */
      z.object({ kind: z.literal("outcome"), outcome: z.string() }),
      /**
       * A new Task in Backlog in one Project, waiting from the start for the Tasks `blockedBy`
       * names; `taskId` is null until the user applied it.
       */
      z.object({
        kind: z.literal("add-task"),
        title: z.string(),
        projectId: z.string(),
        priority: prioritySchema,
        description: z.string(),
        blockedBy: z.array(z.uuid()),
        taskId: z.uuid().nullable(),
      }),
      /** One of its Tasks (`taskId`) made to wait for any Task (`blockerId`). */
      z.object({ kind: z.literal("add-dependency"), taskId: z.uuid(), blockerId: z.uuid() }),
      z.object({ kind: z.literal("remove-dependency"), taskId: z.uuid(), blockerId: z.uuid() }),
      /** One of its Tasks (`taskId`) under a new title, or with a new Description, whole. */
      z.object({ kind: z.literal("task-title"), taskId: z.uuid(), title: z.string() }),
      z.object({ kind: z.literal("task-description"), taskId: z.uuid(), description: z.string() }),
      /**
       * Another Pipeline as the Initiative's Pipeline in one Project it spans; null is None, which
       * applying refuses, as whether a Project has one was fixed at Confirm.
       */
      z.object({
        kind: z.literal("pipeline"),
        projectId: z.string(),
        pipelineId: z.string().nullable(),
      }),
    ]),
  }),
  /**
   * Devops' change to a Project's install command, install inputs and commands: each field now and
   * as proposed. Applying is refused once one changed.
   */
  z.object({
    kind: z.literal("project-commands"),
    projectId: z.string(),
    changes: proposedProjectCommandsSchema,
  }),
  /**
   * Devops' change to a Project's test targets: each target now and as proposed, Secret variables
   * by name alone. Applying is refused once one changed or a target fails the page's rules.
   */
  z.object({
    kind: z.literal("test-targets"),
    projectId: z.string(),
    changes: proposedTestTargetsSchema,
  }),
  /**
   * Devops' change to a Project's Actions: each Action now and as proposed. Applying is refused
   * once one changed or an Action fails the page's rules.
   */
  z.object({
    kind: z.literal("actions"),
    projectId: z.string(),
    changes: proposedActionsSchema,
  }),
  /**
   * Devops' new Stages for a library Pipeline, its whole flow, and its Stages when drafted (now).
   * Applying is refused once they changed or the new ones fail the check.
   */
  z.object({
    kind: z.literal("pipeline"),
    pipelineId: z.string(),
    from: z.array(stageSchema),
    to: z.array(stageSchema),
    /** Where the proposal puts End on the canvas; absent keeps where it stands. */
    endPosition: stagePositionSchema.optional(),
    /** Null for a Proposal drafted before Proposals carried routes. */
    routes: proposedRoutesSchema.nullable(),
  }),
  /**
   * Devops' new Stage for a Stage template, and its Stage when drafted (now). Applying is refused
   * once it changed.
   */
  z.object({
    kind: z.literal("stage-template"),
    templateId: z.string(),
    from: stageSchema,
    to: stageSchema,
  }),
  /**
   * Devops' new Project Pipeline of a Project (`from` null), or its change to one: its fields when
   * drafted and as proposed. `pipelineId` is null for a new one until the user applied it. Applying
   * is refused once one changed; it never sets the Project's default.
   */
  z.object({
    kind: z.literal("project-pipeline"),
    projectId: z.string(),
    pipelineId: z.string().nullable(),
    from: projectPipelineFieldsSchema.nullable(),
    to: projectPipelineFieldsSchema,
    /** Its Stages' routes as they were and as proposed. */
    routes: proposedRoutesSchema.nullable(),
  }),
  /**
   * A Project Devops drafted to onboard: applying it adds the Project and its Onboard Task, Ready
   * on the Onboard Pipeline. Both ids are null until the user applied it. A repository on a host
   * has its `repositoryUrl`, and `path` is the folder applying it clones it into.
   */
  z.object({
    kind: z.literal("project"),
    project: newProjectSchema,
    /**
     * The feature switches proposed, in the features' order; a feature not among them is added on.
     * Empty for a Proposal drafted before Proposals carried them.
     */
    features: z.array(proposedFeatureSwitchSchema),
    projectId: z.string().nullable(),
    taskId: z.uuid().nullable(),
  }),
  /**
   * A skill Devops drafted to install from a Source: the one in `folder` (empty for the top) of
   * `repository` at its pinned version, with its name, description and files' paths as read when
   * drafted. Applying fetches it into the library, off until reviewed.
   */
  z.object({
    kind: z.literal("skill-install"),
    repository: z.string(),
    folder: z.string(),
    pinnedVersion: pinnedVersionSchema,
    name: z.string(),
    description: z.string(),
    files: z.array(z.string()),
    filesHash: z.string(),
  }),
  /**
   * An installed skill's update Devops drafted with notes: from the pinned version it had to its
   * Source's newer one, with its files' paths there. GET /skills/:name/update-diff shows the diff
   * while it is open; applying pins the skill at `to`, on or off as it was, refused once it moved
   * off `from`, and keeps the diff as `appliedDiff` (null before, and for one applied before it was
   * kept).
   */
  z.object({
    kind: z.literal("skill-update"),
    name: z.string(),
    repository: z.string(),
    folder: z.string(),
    from: pinnedVersionSchema,
    to: pinnedVersionSchema,
    notes: z.string(),
    files: z.array(z.string()),
    filesHash: z.string(),
    appliedDiff: z.object({ diff: z.string(), diffCut: z.boolean() }).nullable(),
  }),
  /**
   * A written skill someone drafted in their chat: applying adds it as the Write form does, off
   * until the user has reviewed it.
   */
  z.object({
    kind: z.literal("skill"),
    name: z.string(),
    description: z.string(),
    instructions: z.string(),
  }),
  /**
   * A call of an Office action the person's Authority rules Proposal: the action by its tool name and
   * `title`, its `subject`, and each field it changes. Its input stays in the service. `fingerprint`
   * is taken of the fields its handler reads and writes when drafted; applying is refused, and the
   * card reads Out of date (`outOfDate`), once they changed since.
   */
  z.object({
    kind: z.literal("office-action"),
    action: z.string(),
    title: z.string(),
    subject: officeActionSubjectSchema,
    fields: z.array(changedFieldSchema),
    fingerprint: z.string(),
    outOfDate: z.boolean(),
    /**
     * For `hire_role` from scratch and `change_role_card` only: the card the call gives, its
     * Authority made, which "Edit before applying" opens in the Role card form; applying then takes
     * the edited card (`proposalApplicationSchema`'s `card`).
     */
    editableCard: savedRoleCardSchema.nullable().optional(),
    /**
     * For `add_library_pipeline`, `change_library_pipeline`, `add_stage_template` and
     * `change_stage_template` only: the call's input, which "Edit before applying" opens in the
     * Pipeline or Stage template editor; applying then takes the edited input
     * (`proposalApplicationSchema`'s `actionInput`).
     */
    editableInput: z.record(z.string(), z.unknown()).nullable().optional(),
  }),
  /** A kind of change a later release kept, which this release can't read; its card only says so. */
  z.object({ kind: z.literal("unknown") }),
]);
export type ProposedChange = z.infer<typeof proposedChangeSchema>;

/**
 * Why The Office declined a Proposal on its own: its Consultation on a Task closed, or the user
 * applied a newer Proposal changing some of the same (`proposalId`).
 */
export const proposalDeclinedBecauseSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("consultation-closed") }),
  /** Its chat Thread was deleted, which took the Proposal with it: the event only says so. */
  z.object({ kind: z.literal("thread-deleted") }),
  z.object({ kind: z.literal("superseded"), proposalId: z.uuid() }),
]);
export type ProposalDeclinedBecause = z.infer<typeof proposalDeclinedBecauseSchema>;

/**
 * Open until a user applies or declines it; nothing changes before they apply it. `by` is the user
 * who did, null on a Proposal from before users existed and on one The Office declined on its own,
 * which says why (`because`, null otherwise).
 */
export const proposalStatusSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("open") }),
  z.object({ kind: z.literal("applied"), at: z.iso.datetime(), by: userRefSchema.nullable() }),
  z.object({
    kind: z.literal("declined"),
    at: z.iso.datetime(),
    by: userRefSchema.nullable(),
    because: proposalDeclinedBecauseSchema.nullable(),
  }),
]);
export type ProposalStatus = z.infer<typeof proposalStatusSchema>;

/**
 * A change a person drafted for the user to confirm with a click, shown as a card in the Thread it
 * was drafted in. GET /proposals/:id reads one; POST /proposals/:id/apply applies it, taking a
 * `proposalApplicationSchema`, and POST /proposals/:id/decline declines it ("Not now"); both answer
 * with the Proposal as it is then, or a `threadRefusalSchema` that leaves it open.
 */
export const proposalSchema = z.object({
  id: z.uuid(),
  threadId: z.uuid(),
  /** Who drafted it, by the key of their Role. */
  draftedBy: z.string(),
  draftedAt: z.iso.datetime(),
  /** As drafted while open; as applied, with the user's edits, once applied. */
  change: proposedChangeSchema,
  status: proposalStatusSchema,
});
export type Proposal = z.infer<typeof proposalSchema>;

/** GET /proposals/open: every open Proposal, in any Thread, the newest first. */
export const proposalListSchema = z.array(proposalSchema);

/**
 * POST /proposals/:id/apply: a new Role as the user edited it before hiring, from scratch its card
 * (with its skills), from a preset the person's name; neither to apply the Proposal as drafted.
 * For a Proposal of `hire_role` or `change_role_card`, `card` is the card as edited before applying;
 * for one of a library Pipeline or Stage template action, `actionInput` is its input as edited.
 */
export const proposalApplicationSchema = z
  .object({
    card: roleCardSchema.optional(),
    name: z.string().optional(),
    actionInput: z.record(z.string(), z.unknown()).optional(),
  })
  .refine(
    ({ card, name, actionInput }) =>
      [card, name, actionInput].filter((given) => given !== undefined).length <= 1,
    { message: "Give the edited card, the name or the edited input, only one of them." },
  );
export type ProposalApplication = z.infer<typeof proposalApplicationSchema>;

const messageFields = { id: z.uuid(), at: z.iso.datetime() };

/**
 * Whether the user's message reached the person: one written into a running Stage Thread waits for
 * the next safe point, and is not delivered when the Stage's session ends first.
 */
export const messageDeliverySchema = z.enum(["waiting", "delivered", "not-delivered"]);
export type MessageDelivery = z.infer<typeof messageDeliverySchema>;

/** A message of The Office's log of a Thread, which is what the UI shows. */
export const messageSchema = z.discriminatedUnion("kind", [
  z.object({
    ...messageFields,
    kind: z.literal("user"),
    text: z.string(),
    delivery: messageDeliverySchema,
    /** The user who wrote it; null on a message from before users existed. */
    writtenBy: userRefSchema.nullable(),
    /** Who wrote the Handover note the user sent from a Link card, by their Role's key. */
    handoverNoteFrom: z.string().nullable(),
    /** The page open beside the chat drawer as the user sent it, if any. */
    openPage: openPageSchema.nullable(),
    /**
     * Set when the message is a skill command ("/<skill> [input]"): it ran the skill, by its
     * library name, and `text` is the message as written. Absent on an ordinary message.
     */
    skillCommand: z.object({ skill: z.string() }).optional(),
    /** The images it carried, as they were when it was sent; an Attachment may be removed since. */
    images: z.array(messageImageSchema),
  }),
  z.object({ ...messageFields, kind: z.literal("person"), roleKey: z.string(), text: z.string() }),
  /** A few lines the person wrote for whoever continues, when The Office asked for them. */
  z.object({
    ...messageFields,
    kind: z.literal("handover-note"),
    roleKey: z.string(),
    text: z.string(),
  }),
  /** Something the person did with a tool, such as reading a file. */
  z.object({
    ...messageFields,
    kind: z.literal("tool-activity"),
    roleKey: z.string(),
    tool: z.string(),
    summary: z.string(),
  }),
  /** The move the Context policy made as the person took a message: The Office's line. */
  z.object({
    ...messageFields,
    kind: z.literal("context"),
    move: contextMoveSchema,
    reason: contextReasonSchema,
    contextTokens: z.number().int().nonnegative(),
    briefTokens: z.number().int().nonnegative().nullable(),
    /** The Brief the session started with, for the user to read; null when it had none. */
    brief: z.string().nullable(),
  }),
  /**
   * A user (`by`, null before users existed) allowed changes in the Caretaker's Thread, or switched
   * them off: The Office's line.
   */
  z.object({
    ...messageFields,
    kind: z.literal("changes-allowed"),
    allowed: z.boolean(),
    by: userRefSchema.nullable(),
  }),
  /**
   * A Stage session's context passed its soft or hard limit, and The Office asked the Agent for a
   * Handover note: The Office's line.
   */
  z.object({
    ...messageFields,
    kind: z.literal("stage-context-limit"),
    limit: z.enum(["soft", "hard"]),
    contextTokens: z.number().int().nonnegative(),
  }),
  /**
   * The Office's first message in a Thread a Shelf tool started: the tool's own words, which no user
   * wrote or read (spec 2.19.1, "The tool's words are data").
   */
  z.object({
    ...messageFields,
    kind: z.literal("tool-question"),
    toolId: z.uuid(),
    toolName: z.string(),
    version: z.int().positive(),
    /** Whether it asked while it ran in the background, rather than from its open page. */
    inBackground: z.boolean(),
    question: z.string(),
    /** What the question is about; empty for none. */
    material: z.string(),
  }),
  /**
   * The Stage went on in a fresh session of the same Stage Thread, briefed with its Brief and the
   * Handover note, if the Agent wrote one: The Office's line.
   */
  z.object({
    ...messageFields,
    kind: z.literal("stage-session-restarted"),
    /** The ended session's context when it handed over. */
    contextTokens: z.number().int().nonnegative(),
    handoverNotePassedOn: z.boolean(),
    /** The Brief the fresh session started with, for the user to read. */
    brief: z.string(),
  }),
  /** Why the person couldn't answer. */
  z.object({ ...messageFields, kind: z.literal("failure"), reason: z.string() }),
  /**
   * The engine refused the person's turn as a usage window of its account is used up, until
   * `resetsAt`: The Office's notice, no failure. `window` is the engine's window by the port's name
   * (`five-hour`, `seven-day`, …), or the engine's own name for one the port doesn't name.
   */
  z.object({
    ...messageFields,
    kind: z.literal("usage-window-used-up"),
    engineName: z.string(),
    window: z.string(),
    resetsAt: z.iso.datetime(),
  }),
  /**
   * The engine `fromName` refused a turn as its usage window `window` is used up until `resetsAt`,
   * so the session went on on the Stand-in Engine `toName`: The Office's notice, such as "Claude
   * Code's 5-hour window was used up until 14:00, so the Stage went on on Claude Code 2". In a
   * person's Thread (a chat, a Consultation, a planning Thread) `personName` names who went on: "…,
   * so Pam went on on Claude Code 2"; absent in a Stage Thread. `window` as in
   * `usage-window-used-up`.
   */
  z.object({
    ...messageFields,
    kind: z.literal("engine-switched"),
    fromName: z.string(),
    toName: z.string(),
    window: z.string(),
    resetsAt: z.iso.datetime(),
    personName: z.string().optional(),
    /**
     * The stand-in started the Thread fresh, being of another engine type or one whose session
     * can't be carried: "…, so Pam went on on Codex, starting fresh". Absent on a carried session
     * and on lines before it, which read as false.
     */
    fresh: z.boolean().optional(),
  }),
  /**
   * A model a level of the model and effort cascade set isn't offered by the engine the session
   * landed on, so `personName` works with its default `model` there: The Office's line as the
   * session starts, "Pam works with <model> on <engineName>, which doesn't offer <notOffered>."
   */
  z.object({
    ...messageFields,
    kind: z.literal("model-gave-way"),
    personName: z.string(),
    model: z.string(),
    engineName: z.string(),
    notOffered: z.string(),
  }),
  /**
   * The user held the Stage with Pause or Stop, the fire alarm held it, or a used-up usage window
   * did, which is no failure: The Office's line.
   */
  z.object({
    ...messageFields,
    kind: z.literal("held"),
    heldBy: z.enum(["pause", "stop", "alarm", "usage-window"]),
    text: z.string(),
  }),
  /** A Decision the person opened (The Office, when null), as its card shows it now, answered or not. */
  z.object({
    ...messageFields,
    kind: z.literal("decision"),
    roleKey: z.string().nullable(),
    decision: decisionSchema,
  }),
  /**
   * The user answered the Decision, sending it into the asking session, or to the Task's Pipeline
   * for The Office's and a Stage Thread's: the answer as given, and the Decision as it is now (open
   * again when the answer never reached a session). `atUsersRequest` names the person who gave it
   * for the user; null when the user did.
   */
  z.object({
    ...messageFields,
    kind: z.literal("decision-answer"),
    formAnswer: decisionFormAnswerSchema,
    atUsersRequest: atUsersRequestSchema.nullable(),
    decision: decisionSchema,
  }),
  /**
   * The Office's line in a Consultation: what was asked as it opened, such as "Angela asks you to:
   * …", and the Consultant's answer once it reached the asker, such as "Your answer to Angela: …".
   */
  z.object({
    ...messageFields,
    kind: z.literal("consultation-line"),
    decisionId: z.uuid(),
    text: z.string(),
  }),
  /** The Office's line when the user shared a tab with the Thread or the share ended (spec 2.16). */
  z.object({ ...messageFields, kind: z.literal("shared-tab-line"), text: z.string() }),
  /** A Proposal the person drafted, as its card shows it now: open, applied or declined. */
  z.object({
    ...messageFields,
    kind: z.literal("proposal"),
    roleKey: z.string(),
    proposal: proposalSchema,
  }),
  /**
   * The Office Manager points the user to a person (`roleKey` posted it), about a Task when it
   * names one, with a Handover note the user may edit or leave out before sending it themselves in
   * a new chat Thread with them. `letGo` is read as the log is.
   */
  z.object({
    ...messageFields,
    kind: z.literal("link-card"),
    roleKey: z.string(),
    to: z.object({ roleKey: z.string(), letGo: z.boolean() }),
    taskId: z.uuid().nullable(),
    note: z.string(),
  }),
  /** An Idea the person captured in the chat (`roleKey`), shown as its card: GET /ideas/:id reads it. */
  z.object({ ...messageFields, kind: z.literal("idea"), roleKey: z.string(), ideaId: z.uuid() }),
  /**
   * The Office Manager (`roleKey`) shows the Office status: Office-wide, who is on what and what
   * waits on the user, read from GET /now whenever the card is shown.
   */
  z.object({ ...messageFields, kind: z.literal("office-status"), roleKey: z.string() }),
  /**
   * A version of a Shelf tool the person (`roleKey`) made (spec 2.19, "Making and changing a tool"),
   * shown as its card: GET /shelf-tools/:id reads it. `toolName` is the name it had then, for a
   * tool that has left the shelf since.
   */
  z.object({
    ...messageFields,
    kind: z.literal("shelf-tool-version"),
    roleKey: z.string(),
    toolId: z.uuid(),
    toolName: z.string(),
    version: z.int().positive(),
  }),
  /** A tool call that was refused, with the reason the person read. */
  z.object({
    ...messageFields,
    kind: z.literal("refusal"),
    roleKey: z.string(),
    tool: z.string(),
    reason: z.string(),
  }),
  /**
   * One of the session's MCP servers didn't start: The Office's line, with why (every Server value
   * replaced), or null when the engine doesn't say.
   */
  z.object({
    ...messageFields,
    kind: z.literal("mcp-server-not-started"),
    server: z.string(),
    reason: z.string().nullable(),
  }),
]);
export type Message = z.infer<typeof messageSchema>;

/** GET /threads/:id/messages: in the order they were logged. */
export const messageListSchema = z.array(messageSchema);

/**
 * `?after=<message id>` of GET /threads/:id/messages: only the messages logged after that one, as a
 * page holding the log up to it reads on; left out, the whole log. A message not in the Thread's
 * log answers 404.
 */
export const threadMessagesQuerySchema = z.object({ after: z.uuid().optional() });
export type ThreadMessagesQuery = z.infer<typeof threadMessagesQuerySchema>;

/** What a refused Thread change answers: every reason, also joined into Nest's `message`. */
export const threadRefusalSchema = z.object({
  statusCode: z.literal(422),
  message: z.string(),
  reasons: z.array(z.string()).min(1),
});
export type ThreadRefusal = z.infer<typeof threadRefusalSchema>;

/** The Context policy's size threshold, in tokens, as Settings › Office limits steps it. */
export const SIZE_THRESHOLD_TOKENS = { min: 5_000, max: 200_000, step: 5_000 } as const;

/**
 * Above this much context added since a session's first turn, a cooled Thread starts fresh
 * (spec §2.5).
 */
export const sizeThresholdSchema = z.object({
  sizeThreshold: z
    .int()
    .min(SIZE_THRESHOLD_TOKENS.min)
    .max(SIZE_THRESHOLD_TOKENS.max)
    .multipleOf(SIZE_THRESHOLD_TOKENS.step),
});
export type SizeThreshold = z.infer<typeof sizeThresholdSchema>;

/** GET and PUT /settings/stage-context-limits: the Office defaults of every Agent Stage's limits. */
export const stageContextLimitsSettingSchema = z.object({
  stageContextLimits: stageContextLimitsSchema,
});
export type StageContextLimitsSetting = z.infer<typeof stageContextLimitsSettingSchema>;

/** GET and PUT /settings/drawn-parts: whether people may answer with drawn parts in chats (spec §2.4.4). */
export const drawnPartsSettingSchema = z.object({ drawnParts: z.boolean() });
export type DrawnPartsSetting = z.infer<typeof drawnPartsSettingSchema>;

/** About 5k tokens, which every session carries. */
export const OFFICE_INSTRUCTIONS_MAX_CHARACTERS = 20_000;

/**
 * The text every new session gets (spec §2.2). Trimmed, so a blank text saves as empty and adds
 * nothing to a session; the lines inside it stay as written.
 */
export const officeInstructionsSchema = z.object({
  officeInstructions: z.string().trim().max(OFFICE_INSTRUCTIONS_MAX_CHARACTERS),
});
export type OfficeInstructions = z.infer<typeof officeInstructionsSchema>;

/**
 * How a Sub-agent or a Process ended (spec 2.9): stopped by the Agent's TaskStop, an interrupt, the
 * session's end, or no longer seen after The Office restarted.
 */
export const endingSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("finished") }),
  z.object({ state: z.literal("failed"), reason: z.string() }),
  z.object({
    state: z.literal("stopped"),
    by: z.enum(["agent", "interrupt", "session-end", "restart"]),
  }),
]);
export type Ending = z.infer<typeof endingSchema>;

export const subAgentOrProcessStateSchema = z.enum(["running", "finished", "failed", "stopped"]);
export type SubAgentOrProcessState = z.infer<typeof subAgentOrProcessStateSchema>;

const subAgentOrProcessFields = {
  /** The id of the tool call that started it; its messages name it as `withinToolCall`. */
  callId: z.string(),
  /** The engine's own id, which TaskStop names, once the engine gave it. */
  engineTaskId: z.string().nullable(),
  /** The Sub-agent that started it, by its `callId`; null for the session's Agent. */
  startedBy: z.string().nullable(),
  description: z.string(),
  state: subAgentOrProcessStateSchema,
  ending: endingSchema.nullable(),
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime().nullable(),
  /** Counts its changes: of two copies, the one with the higher revision is newer. */
  revision: z.number().int().nonnegative(),
  /** The sequence of its last message or output chunk; 0 before the first. */
  lastSequence: z.number().int().nonnegative(),
};

export const subAgentSchema = z.object({
  kind: z.literal("sub-agent"),
  ...subAgentOrProcessFields,
  /** Such as "general-purpose" or "Explore". */
  agentKind: z.string().nullable(),
  prompt: z.string(),
  background: z.boolean(),
  reportedBack: z.string().nullable(),
  toolCallCount: z.number().int().nullable(),
  totalTokens: z.number().int().nullable(),
  /** How many of its earliest messages and tool calls aren't kept. */
  earlierMessagesNotKept: z.number().int().nonnegative(),
});
export type SubAgent = z.infer<typeof subAgentSchema>;

export const processSchema = z.object({
  kind: z.literal("process"),
  ...subAgentOrProcessFields,
  commandLine: z.string(),
  /** Null when the engine gives none (Claude Code). */
  exitCode: z.number().int().nullable(),
  /** How many bytes of its earliest output aren't kept. */
  earlierOutputNotKept: z.number().int().nonnegative(),
});
export type Process = z.infer<typeof processSchema>;

export const subAgentOrProcessSchema = z.discriminatedUnion("kind", [
  subAgentSchema,
  processSchema,
]);
export type SubAgentOrProcess = z.infer<typeof subAgentOrProcessSchema>;

/** GET /threads/:id/sub-agents-and-processes: the Thread's current session's, as they started. */
export const subAgentsAndProcessesSchema = z.array(subAgentOrProcessSchema);

/** `?after=<sequence>` of the two reads: what came after it; 0, or left out, reads all kept. */
export const afterSequenceQuerySchema = z.object({
  after: z.coerce.number().int().nonnegative().default(0),
});
export type AfterSequenceQuery = z.infer<typeof afterSequenceQuerySchema>;

const sequenced = { sequence: z.number().int().positive(), at: z.iso.datetime() };

/** A Sub-agent's message or tool call, as a Thread logs its Agent's. */
export const subAgentMessageSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("text"), ...sequenced, text: z.string() }),
  z.object({
    kind: z.literal("tool-activity"),
    ...sequenced,
    tool: z.string(),
    summary: z.string(),
  }),
  z.object({ kind: z.literal("refusal"), ...sequenced, tool: z.string(), reason: z.string() }),
]);
export type SubAgentMessage = z.infer<typeof subAgentMessageSchema>;

/** GET /threads/:id/sub-agents/:callId/messages?after=: those after `after`, up to `lastSequence`. */
export const subAgentMessagesSchema = z.object({
  messages: z.array(subAgentMessageSchema),
  lastSequence: z.number().int().nonnegative(),
  earlierNotKept: z.number().int().nonnegative(),
});
export type SubAgentMessages = z.infer<typeof subAgentMessagesSchema>;

/** A Process's output as it came, in whole lines, masked. */
export const outputChunkSchema = z.object({
  sequence: z.number().int().positive(),
  text: z.string(),
});
export type OutputChunk = z.infer<typeof outputChunkSchema>;

/** GET /threads/:id/processes/:callId/output?after=: what came after `after`, up to `lastSequence`. */
export const processOutputSchema = z.object({
  chunks: z.array(outputChunkSchema),
  lastSequence: z.number().int().nonnegative(),
  /** In bytes: "1.9 MB of earlier output isn't kept". */
  earlierNotKept: z.number().int().nonnegative(),
});
export type ProcessOutput = z.infer<typeof processOutputSchema>;

/**
 * The list with `item` put in by its `callId`, whatever order start, change and end events come
 * in: an older copy never replaces a newer one, and an ended item never goes back to Running.
 */
export function withSubAgentOrProcess(
  list: readonly SubAgentOrProcess[],
  item: SubAgentOrProcess,
): SubAgentOrProcess[] {
  const index = list.findIndex(({ callId }) => callId === item.callId);
  if (index === -1) return [...list, item];
  const kept = list[index];
  if (kept === undefined || !isNewer(item, kept)) return [...list];
  return list.map((each, at) => (at === index ? item : each));
}

function isNewer(item: SubAgentOrProcess, than: SubAgentOrProcess): boolean {
  if (than.state !== "running" && item.state === "running") return false;
  if (than.state === "running" && item.state !== "running") return true;
  return item.revision > than.revision;
}

const threadWebEventFields = { threadId: z.uuid(), home: homeSchema };
const decisionWebEventFields = { ...threadWebEventFields, decisionId: z.uuid() };
const proposalWebEventFields = { ...threadWebEventFields, proposalId: z.uuid() };

/**
 * The Conversations events the web receives; each names the Thread and its home, but the size
 * threshold's change, which touches every Thread's label, and the Office instructions' change.
 */
export const threadWebEventSchema = z.discriminatedUnion("type", [
  webEventSchema.extend({ type: z.literal("thread.started"), ...threadWebEventFields }),
  webEventSchema.extend({ type: z.literal("thread.renamed"), ...threadWebEventFields }),
  /** The user saw more of a chat Thread, in one tab: the others update what they show as answered. */
  webEventSchema.extend({ type: z.literal("thread.seen"), ...threadWebEventFields }),
  /**
   * Messages joined the Thread's log, which a page reads on from the last message it holds
   * (`GET /threads/:id/messages?after=`). `threadChanged` when the Thread changed with them (its
   * title, its state or its session), so what shows it whole or as a row reads it again too.
   */
  webEventSchema.extend({
    type: z.literal("thread.messages-logged"),
    ...threadWebEventFields,
    threadChanged: z.boolean(),
  }),
  /** A chat Thread or an Experiment's was deleted: every browser drops its row, its tab and an open Thread says so. */
  webEventSchema.extend({ type: z.literal("thread.deleted"), ...threadWebEventFields }),
  webEventSchema.extend({ type: z.literal("thread.turn-ended"), ...threadWebEventFields }),
  /** The running turn counted more tokens: the Thread's tokens now, as GET /threads/:id has them. */
  webEventSchema.extend({
    type: z.literal("thread.tokens-counted"),
    ...threadWebEventFields,
    tokens: tokenTotalsSchema,
  }),
  /**
   * The running turn read the session's context again, after one of the model's answers: the size
   * now, and the window as last read, as GET /threads/:id's `context` has them.
   */
  webEventSchema.extend({
    type: z.literal("thread.context-read"),
    ...threadWebEventFields,
    contextTokens: z.number().int().nonnegative(),
    contextWindow: z.number().int().positive().nullable(),
  }),
  webEventSchema.extend({ type: z.literal("thread.delivery-marked"), ...threadWebEventFields }),
  webEventSchema.extend({ type: z.literal("thread.override-chosen"), ...threadWebEventFields }),
  webEventSchema.extend({ type: z.literal("thread.decision-opened"), ...decisionWebEventFields }),
  webEventSchema.extend({
    type: z.literal("thread.decision-answered"),
    ...decisionWebEventFields,
  }),
  /** The session the answer went to never started: the Decision waits on the user again. */
  webEventSchema.extend({
    type: z.literal("thread.decision-reopened"),
    ...decisionWebEventFields,
  }),
  /**
   * The Decision's Task was dropped, or its Initiative ended: it was closed unanswered, and nobody
   * waits on it now.
   */
  webEventSchema.extend({
    type: z.literal("thread.decision-closed"),
    ...decisionWebEventFields,
  }),
  webEventSchema.extend({
    type: z.literal("thread.proposal-drafted"),
    ...proposalWebEventFields,
  }),
  webEventSchema.extend({
    type: z.literal("thread.proposal-applied"),
    ...proposalWebEventFields,
  }),
  webEventSchema.extend({
    type: z.literal("thread.proposal-declined"),
    ...proposalWebEventFields,
  }),
  /** Each carries the whole item, which the page puts in its list (`withSubAgentOrProcess`). */
  webEventSchema.extend({
    type: z.literal("thread.sub-agent-started"),
    ...threadWebEventFields,
    item: subAgentSchema,
  }),
  webEventSchema.extend({
    type: z.literal("thread.sub-agent-changed"),
    ...threadWebEventFields,
    item: subAgentSchema,
  }),
  webEventSchema.extend({
    type: z.literal("thread.sub-agent-ended"),
    ...threadWebEventFields,
    item: subAgentSchema,
  }),
  webEventSchema.extend({
    type: z.literal("thread.process-started"),
    ...threadWebEventFields,
    item: processSchema,
  }),
  webEventSchema.extend({
    type: z.literal("thread.process-ended"),
    ...threadWebEventFields,
    item: processSchema,
  }),
  /**
   * A Sub-agent's new messages and tool calls, each with its sequence: sent only to a subscription
   * scoped to the Thread (`THREAD_SCOPED_EVENT_TYPES`).
   */
  webEventSchema.extend({
    type: z.literal("thread.sub-agent-messages"),
    ...threadWebEventFields,
    callId: z.string(),
    messages: z.array(subAgentMessageSchema),
  }),
  /** A Process's new output chunk with its sequence, scoped to the Thread as the messages are. */
  webEventSchema.extend({
    type: z.literal("thread.process-output"),
    ...threadWebEventFields,
    callId: z.string(),
    chunk: outputChunkSchema,
  }),
  webEventSchema.extend({ type: z.literal("context-policy.size-threshold-changed") }),
  webEventSchema.extend({ type: z.literal("office-instructions.changed") }),
  webEventSchema.extend({ type: z.literal("drawn-parts-setting.changed") }),
]);
export type ThreadWebEvent = z.infer<typeof threadWebEventSchema>;

/** Office action: the size threshold of Settings › Office limits. */
export const SET_SIZE_THRESHOLD_ACTION = officeAction({
  name: "set_size_threshold",
  title: "Change the size threshold",
  description: `Sets, once a Thread's cache has cooled, how many tokens the conversation may have added since its session began before its next message starts a fresh session with a Brief: from ${SIZE_THRESHOLD_TOKENS.min} to ${SIZE_THRESHOLD_TOKENS.max} in steps of ${SIZE_THRESHOLD_TOKENS.step}. Answers the new threshold.`,
  input: sizeThresholdSchema,
  answer: sizeThresholdSchema,
  route: { method: "PUT", path: "/settings/size-threshold" },
  area: "officeSettings",
  group: "officeSettings",
  offLimitsToTools: true,
  subject: () => ({ kind: "office-setting", id: "size-threshold" }),
});

/** Office action: the Office instructions of Settings. */
export const SET_OFFICE_INSTRUCTIONS_ACTION = officeAction({
  name: "set_office_instructions",
  title: "Change the Office instructions",
  description: `Replaces the Office instructions: the one text of general guidelines every person's session gets with their Role's instructions, from the next session on, at most ${OFFICE_INSTRUCTIONS_MAX_CHARACTERS} characters. The text is given whole, not only the lines that change: read the current text with read_office_instructions first. Answers the saved text.`,
  input: officeInstructionsSchema,
  answer: officeInstructionsSchema,
  route: { method: "PUT", path: "/settings/office-instructions" },
  area: "officeSettings",
  group: "officeSettings",
  offLimitsToTools: true,
  subject: () => ({ kind: "office-setting", id: "office-instructions" }),
});

/** Office action: the Stage context limits of Settings › Office limits. */
export const SET_STAGE_CONTEXT_LIMITS_ACTION = officeAction({
  name: "set_stage_context_limits",
  title: "Change the Stage context limits",
  description:
    "Sets the Office defaults of every Agent Stage's context limits, given whole, and answers the limits saved.",
  input: stageContextLimitsSettingSchema,
  answer: stageContextLimitsSettingSchema,
  route: { method: "PUT", path: "/settings/stage-context-limits" },
  area: "officeSettings",
  group: "officeSettings",
  offLimitsToTools: true,
  subject: () => ({ kind: "office-setting", id: "stage-context-limits" }),
});

/** Office action: the Drawn parts switch of Settings › Office instructions. */
export const SET_DRAWN_PARTS_ACTION = officeAction({
  name: "set_drawn_parts",
  title: "Switch drawn parts on or off",
  description:
    "Switches on or off whether people may answer with drawn parts (charts, stat cards, comparisons and lists of Tasks) in their chats, from each chat's next message. Earlier drawn answers stay as they are. Answers the setting saved.",
  input: drawnPartsSettingSchema,
  answer: drawnPartsSettingSchema,
  route: { method: "PUT", path: "/settings/drawn-parts" },
  area: "officeSettings",
  group: "officeSettings",
  offLimitsToTools: true,
  subject: () => ({ kind: "office-setting", id: "drawn-parts" }),
});

/** Conversations' Office actions on Office settings, each declared above. */
export const CONVERSATIONS_SETTINGS_OFFICE_ACTIONS = [
  SET_SIZE_THRESHOLD_ACTION,
  SET_OFFICE_INSTRUCTIONS_ACTION,
  SET_STAGE_CONTEXT_LIMITS_ACTION,
  SET_DRAWN_PARTS_ACTION,
] as const;
