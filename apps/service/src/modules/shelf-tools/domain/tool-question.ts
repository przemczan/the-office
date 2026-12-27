import { storableText } from "./background-run.js";
import type { UserMention } from "./shelf-tool.js";
import { ToolCallRefused, type ToolCallRefusalCode } from "./tool-call.js";
import { refusedTitle, type RecordPlace } from "./tool-create.js";

/** What a tool asks of the people picked for it (spec §2.19.1, "Asking a person"). */
export type ToolPeopleCall =
  | { readonly call: "people.list" }
  | {
      readonly call: "ask";
      /** The key of the Role they fill, as `people.list` gives it. */
      readonly person: string;
      readonly question: string;
      /** What the question is about; empty for none. */
      readonly material: string;
    };

/** A person a tool may be allowed to ask. */
export interface AskablePerson {
  readonly roleKey: string;
  readonly name: string;
}

/** Spec §2.19.1, "Powers' limits": those asked first included. */
export const QUESTIONS_AN_HOUR = 20;
export const QUESTION_LENGTH = 8_000;
export const MATERIAL_LENGTH = 100_000;

/** The question with its material, as text that can be kept. */
export interface QuestionText {
  readonly question: string;
  readonly material: string;
}

export function storableQuestion({ question, material }: QuestionText): QuestionText {
  return { question: storableText(question), material: storableText(material) };
}

export function refuseBadLength({ question, material }: QuestionText): void {
  if (question.trim() === "") throw new ToolCallRefused("wrong-call", "The question is empty.");
  refusePast(QUESTION_LENGTH, question, "A question");
  refusePast(MATERIAL_LENGTH, material, "A question's material");
}

function refusePast(most: number, text: string, what: string): void {
  if (text.length <= most) return;
  throw new ToolCallRefused(
    "limit",
    `${what} has at most ${most.toLocaleString("en-US")} characters.`,
  );
}

/** Which version of the tool asked, and who had it open; null when it ran in the background. */
export interface QuestionSource {
  readonly toolId: string;
  readonly version: number;
  readonly openedBy: UserMention | null;
  /** The tools behind the events the asking had: none is told of what the person does. */
  readonly causes: readonly string[];
}

/** A question whole, with the person as they are called now. */
export interface QuestionContent extends QuestionText {
  readonly person: AskablePerson;
}

/** A question the user answers first; the page's call waits meanwhile. */
export class QuestionAskedFirst {
  constructor(
    readonly id: string,
    readonly content: QuestionContent,
  ) {}
}

/** How a question ended, as its tool is told: `declined` by the user, before anyone was asked. */
export type ToolQuestionOutcome = "answered" | "declined" | "stopped" | "failed";

/** How a question stands in the tool's record: `answering` from just before its Thread opens. */
export type ToolQuestionState = "asked" | "answering" | ToolQuestionOutcome | "refused";

/** A question that counts toward the limit an hour: put at once, or asked first. */
export interface NewToolQuestion extends QuestionSource {
  readonly id: string;
  readonly content: QuestionContent;
  readonly state: "asked" | "answering";
  /** The id its Thread will have; null while it is asked first. */
  readonly threadId: string | null;
  readonly at: Date;
}

/** A question The Office refused, joined to the last one refused for the same reason. */
export interface RefusedQuestion extends QuestionSource {
  readonly person: AskablePerson;
  /** Its start alone. */
  readonly question: string;
  readonly code: ToolCallRefusalCode;
  readonly refusal: string;
  readonly at: Date;
}

/** As much of a refused question as the record keeps. */
export function refusedQuestion(question: string): string {
  return refusedTitle(question);
}

/** One question in the tool's record. */
export interface ToolQuestionEntry {
  readonly id: string;
  readonly person: AskablePerson;
  readonly question: string;
  readonly state: ToolQuestionState;
  readonly threadId: string | null;
  /** What it used so far, over every day. */
  readonly tokens: number;
  readonly version: number;
  readonly openedBy: UserMention | null;
  readonly at: Date;
  readonly firstAt: Date;
  readonly times: number;
  readonly allowed: { readonly by: UserMention; readonly at: Date } | null;
  readonly refusal: string | null;
}

/** Where a page of the questions ended. */
export type QuestionPlace = RecordPlace;

/** A question asked first in the background, which waits for a user. */
export interface WaitingQuestion {
  readonly toolId: string;
  readonly id: string;
  readonly content: QuestionContent;
  readonly askedAt: Date;
}

/** How a question ended, with the person's message when they answered. */
export interface QuestionEnding {
  readonly outcome: ToolQuestionOutcome;
  readonly answer?: string | undefined;
}

/** A question that ended, which its tool isn't told of yet. */
export interface UntoldQuestion extends QuestionSource {
  readonly id: string;
  readonly ending: QuestionEnding;
  readonly endedAt: Date;
}
