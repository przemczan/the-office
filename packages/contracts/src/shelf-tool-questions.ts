import { z } from "zod";

// The questions a Shelf tool puts to the people of The Office a user picked for it, with
// `office.ask` (spec 2.19.1, "Asking a person"): the calls, what the user is asked first, the
// tool's record and the tokens of its day.

/** Questions one tool asks an hour, those asked first included. */
export const SHELF_TOOL_QUESTIONS_AN_HOUR = 20;
export const SHELF_TOOL_QUESTION_MAX_LENGTH = 8_000;
export const SHELF_TOOL_MATERIAL_MAX_LENGTH = 100_000;

/** What the daily token limit's field starts at, and the least it takes. */
export const SHELF_TOOL_TOKEN_LIMIT_START = 200_000;
export const SHELF_TOOL_TOKEN_LIMIT_MIN = 10_000;

/** A person by the key of the Role they fill, as `people.list` gives it. */
const personKeySchema = z.string().min(1);

/** Each call about people; `shelfToolCallSchema` takes them beside the others. */
export const shelfToolQuestionCallSchemas = [
  z.strictObject({ call: z.literal("people.list") }),
  z.strictObject({
    call: z.literal("ask"),
    person: personKeySchema,
    question: z.string(),
    /** What the question is about, such as a log or a web page; empty for none. */
    material: z.string().default(""),
  }),
] as const;

/** What each call answers, by its name. */
export const shelfToolQuestionAnswerSchemas = {
  "people.list": z.object({
    /** The people picked for the tool who can be asked now. */
    people: z.array(z.object({ id: z.string(), name: z.string() })).readonly(),
  }),
  /** The question's id, which the event `question.answered` names. */
  ask: z.object({ id: z.uuid() }),
} as const;

export type ShelfToolQuestionCallName = keyof typeof shelfToolQuestionAnswerSchemas;
export type ShelfToolQuestionAnswers = {
  readonly [Name in ShelfToolQuestionCallName]: z.infer<
    (typeof shelfToolQuestionAnswerSchemas)[Name]
  >;
};

/** A question as it would be put, whole. */
export const shelfToolQuestionContentSchema = z.object({
  record: z.literal("question"),
  person: z.object({ roleKey: z.string(), name: z.string() }),
  question: z.string(),
  material: z.string(),
});
export type ShelfToolQuestionContent = z.infer<typeof shelfToolQuestionContentSchema>;

/**
 * POST /shelf-tools/:id/questions/:questionId/answer, its body: true for Ask, false for Don't ask.
 * It answers the tool's waiting call, as POST /shelf-tools/:id/calls would.
 */
export const answerShelfToolQuestionSchema = z.object({ ask: z.boolean() });
export type AnswerShelfToolQuestion = z.infer<typeof answerShelfToolQuestionSchema>;

/** How a question ended, as the tool is told: `declined` by the user, before anyone was asked. */
export const shelfToolQuestionOutcomeSchema = z.enum(["answered", "declined", "stopped", "failed"]);
export type ShelfToolQuestionOutcome = z.infer<typeof shelfToolQuestionOutcomeSchema>;

/**
 * One question in a tool's record. `asked` is one no user allowed yet, `answering` one the person is
 * at; `refused` is as a refused create's.
 */
export const shelfToolRecordQuestionSchema = z.object({
  kind: z.literal("question"),
  id: z.uuid(),
  person: z.object({ roleKey: z.string(), name: z.string() }),
  /** Its start alone for a refused one. */
  question: z.string(),
  state: z.enum(["asked", "answering", ...shelfToolQuestionOutcomeSchema.options, "refused"]),
  /** The Thread it opened in the person's chat; null for one that opened none, or once it is deleted. */
  threadId: z.uuid().nullable(),
  /** What it used so far, over every day. */
  tokens: z.int().nonnegative(),
  version: z.int().positive(),
  /** Who had the tool open; null for one that ran in the background. */
  openedBy: z.string().nullable(),
  /** When the tool asked, the last time for a refusal. */
  at: z.iso.datetime(),
  firstAt: z.iso.datetime(),
  times: z.int().positive(),
  /** Who allowed or declined it, when it was asked first. */
  allowed: z.object({ by: z.string(), at: z.iso.datetime() }).nullable(),
  /** Why it was refused, in words for the user. */
  refusal: z.string().nullable(),
});
export type ShelfToolRecordQuestion = z.infer<typeof shelfToolRecordQuestionSchema>;

/** The tokens a tool may use on an office day, input, output and cache writes together. */
export const shelfToolTokenLimitSchema = z
  .int()
  .min(SHELF_TOOL_TOKEN_LIMIT_MIN, "A daily token limit is 10,000 tokens or more.")
  .max(1_000_000_000, "A daily token limit is 1,000,000,000 tokens at most.");

/** PUT /shelf-tools/:id/token-limit, its body: the limit from now on, today's included. */
export const setShelfToolTokenLimitSchema = z.object({ tokenLimit: shelfToolTokenLimitSchema });
export type SetShelfToolTokenLimit = z.infer<typeof setShelfToolTokenLimitSchema>;

/** GET /shelf-tools/:id/tokens-today: what the tool used of its day, the most first. */
export const shelfToolTokensTodaySchema = z.object({
  used: z.int().nonnegative(),
  /** When the office day turns. */
  resetsAt: z.iso.datetime(),
  usedBy: z.array(
    z.discriminatedUnion("kind", [
      z.object({
        kind: z.literal("question"),
        questionId: z.uuid(),
        question: z.string(),
        roleKey: z.string(),
        /** Null once its Thread is deleted. */
        threadId: z.uuid().nullable(),
        tokens: z.int().positive(),
        startedAt: z.iso.datetime(),
        /** Whether it started on an earlier office day. */
        startedEarlier: z.boolean(),
      }),
      z.object({
        kind: z.literal("task"),
        taskId: z.uuid(),
        /** Null for a Task that is gone. */
        title: z.string().nullable(),
        tokens: z.int().positive(),
        startedAt: z.iso.datetime(),
        startedEarlier: z.boolean(),
      }),
    ]),
  ),
});
export type ShelfToolTokensToday = z.infer<typeof shelfToolTokensTodaySchema>;

/** GET /shelf-tools-people: who a user may pick for a tool to ask, by name. */
export const shelfToolPeopleSchema = z.object({
  people: z.array(z.object({ roleKey: z.string(), name: z.string() })),
});
export type ShelfToolPeople = z.infer<typeof shelfToolPeopleSchema>;
