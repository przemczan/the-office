import { storableText } from "./background-run.js";
import type { UserMention } from "./shelf-tool.js";
import type { AccessKey } from "./tool-access.js";
import type { ToolCallRefusalCode } from "./tool-call.js";

/** An Idea or a Task as a tool asks for it, whole (spec §2.19, "Creating Ideas and Tasks"). */
export type CreateContent =
  | {
      readonly record: "idea";
      readonly title: string;
      readonly notes: string;
      /** Null for an Office-wide Idea. */
      readonly projectId: string | null;
    }
  | {
      readonly record: "task";
      readonly title: string;
      readonly description: string;
      readonly projectId: string;
      readonly priority: "high" | "normal" | "low";
      readonly kind: "feature" | "bug" | "chore";
      readonly tags: readonly string[];
    };

/** The content as it can be kept: a tool may cut its text anywhere, in half a character too. */
export function storableContent(content: CreateContent): CreateContent {
  const title = storableText(content.title);
  return content.record === "idea"
    ? {
        ...content,
        title,
        notes: storableText(content.notes),
        projectId: content.projectId && storableText(content.projectId),
      }
    : {
        ...content,
        title,
        description: storableText(content.description),
        projectId: storableText(content.projectId),
        tags: content.tags.map(storableText),
      };
}

export type CreatedRecord = CreateContent["record"];

/** The call by which a tool creates an Idea or a Task. */
export interface OfficeCreate {
  readonly call: "create";
  readonly content: CreateContent;
}

/** What each create needs allowed, and how a refusal names it. */
export const CREATE_ACCESS: Readonly<
  Record<CreatedRecord, { readonly key: AccessKey; readonly creates: string }>
> = {
  idea: { key: "create-ideas", creates: "Ideas" },
  task: { key: "create-tasks", creates: "Tasks" },
};

/** A create the user answers first; the tool's call waits meanwhile. */
export class CreateAskedFirst {
  constructor(
    readonly id: string,
    readonly content: CreateContent,
  ) {}
}

/**
 * How a create stands in the tool's record: `asked` until the user answers, and `created` from just
 * before Work makes the record, under the id chosen for it, so none is ever made unrecorded.
 */
export type CreateState = "asked" | "created" | "declined" | "refused";

/** Which version of the tool asked, and who had it open; null when it ran in the background. */
export interface CreateSource {
  readonly toolId: string;
  readonly version: number;
  readonly openedBy: UserMention | null;
  /** The tools behind the events the background run had: none is told of what it makes. */
  readonly causes: readonly string[];
}

/** A create that counts toward the limit: made at once, or asked first. */
export interface NewToolCreate extends CreateSource {
  readonly id: string;
  readonly content: CreateContent;
  readonly state: "asked" | "created";
  /** The new record's id; null while it is asked first. */
  readonly recordId: string | null;
  readonly at: Date;
}

/** A create The Office refused, joined to the last one refused for the same reason. */
export interface RefusedCreate extends CreateSource {
  readonly record: CreatedRecord;
  readonly title: string;
  readonly code: ToolCallRefusalCode;
  readonly refusal: string;
  readonly at: Date;
}

/** One create in the tool's record. */
export interface ToolCreateEntry {
  readonly id: string;
  readonly record: CreatedRecord;
  readonly title: string;
  readonly state: CreateState;
  readonly recordId: string | null;
  readonly version: number;
  readonly openedBy: UserMention | null;
  /** The last time, for one refused more than once. */
  readonly at: Date;
  readonly firstAt: Date;
  readonly times: number;
  readonly answered: { readonly by: UserMention; readonly at: Date } | null;
  readonly refusal: string | null;
}

/** Where a page of the record ended. */
export interface RecordPlace {
  readonly at: Date;
  readonly id: string;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Spec §2.19, "Limits": Ideas and Tasks together, those asked first included. */
export const CREATES_AN_HOUR = 20;
/** Spec §2.19, "Limits": a create stays in the record as long as the tool, a refusal this long. */
export const REFUSALS_KEPT_DAYS = 90;
/** A refused create's title may be any text of any length: so much of it is kept. */
const REFUSED_TITLE_LENGTH = 200;

/** The creates since then count toward the limit, and a refusal since then is joined by its next. */
export function anHourBefore(now: Date): Date {
  return new Date(now.getTime() - HOUR_MS);
}

/** How long a user may answer what a page asked: it is open for a day at most. */
const PAGE_ASK_MS = DAY_MS;
/** Spec §2.19, "Limits": how long they may answer what a background run asked. */
const BACKGROUND_ASK_MS = 7 * DAY_MS;

/** The oldest asks a user may still answer. */
export interface OldestAnswerable {
  readonly ofPage: Date;
  readonly inBackground: Date;
}

export function oldestAnswerable(now: Date): OldestAnswerable {
  return {
    ofPage: new Date(now.getTime() - PAGE_ASK_MS),
    inBackground: new Date(now.getTime() - BACKGROUND_ASK_MS),
  };
}

export function answerableUntil(askedInBackgroundAt: Date): Date {
  return new Date(askedInBackgroundAt.getTime() + BACKGROUND_ASK_MS);
}

/** A create asked first in the background, which waits for a user. */
export interface WaitingCreate {
  readonly toolId: string;
  readonly id: string;
  readonly content: CreateContent;
  readonly askedAt: Date;
}

export function oldestRefusalKept(now: Date): Date {
  return new Date(now.getTime() - REFUSALS_KEPT_DAYS * DAY_MS);
}

export function refusedTitle(title: string): string {
  return title.length <= REFUSED_TITLE_LENGTH
    ? title
    : `${title.slice(0, REFUSED_TITLE_LENGTH - 1)}…`;
}
