import { toolWrittenAfter } from "../../../../platform/events/tool-behind.js";
import { ReadingRefused } from "../../../../platform/file-reading/reading-answers.js";
import { withTimeMarksWordedInUtc, type OfficeToolRegistry } from "../../../engine/index.js";
import { ProjectNotFound } from "../../../projects/index.js";
import { AttachmentNotFound } from "../../domain/attachment-not-found.js";
import { AttachmentRefused } from "../../domain/attachment-refused.js";
import type { UserRef } from "../../domain/author.js";
import type { PersonAuthor } from "../../domain/state-change.js";
import { FireAlarmRefused } from "../../domain/fire-alarm-refused.js";
import { IdeaNotFound } from "../../domain/idea-not-found.js";
import { IdeaRefused } from "../../domain/idea-refused.js";
import { InitiativeNotFound } from "../../domain/initiative-not-found.js";
import { InitiativeRefused } from "../../domain/initiative-refused.js";
import { TaskNotFound } from "../../domain/task-not-found.js";
import { TaskRefused } from "../../domain/task-refused.js";
import { RoadmapNotFound, RoadmapRefused } from "../../domain/roadmap.js";
import { WaitRefused } from "../../domain/waits-for.js";
import type { SessionPeople } from "../../ports/session-people.js";

export type OfficeToolResult = Awaited<
  ReturnType<Parameters<OfficeToolRegistry["register"]>[0]["run"]>
>;

/** A tool call The Office can't act on, answered to the Agent as an error. */
export class WorkToolRefused extends Error {}

/**
 * Work's refusals answer the Agent in words it can act on, the times of a queue reason they hold
 * in UTC; anything else fails the call. Words alone are a successful answer.
 */
export async function answered(
  read: () => Promise<string | OfficeToolResult>,
): Promise<OfficeToolResult> {
  try {
    const answer = await read();
    return typeof answer === "string" ? { text: answer, isError: false } : answer;
  } catch (error) {
    if (isWorkRefusal(error)) return { text: refusalWords(error), isError: true };
    throw error;
  }
}

/** A tool's check as the ruling step reads it: Work's refusal in its words, or undefined if none. */
export async function refusalOf(check: () => Promise<void>): Promise<string | undefined> {
  try {
    await check();
    return undefined;
  } catch (error) {
    if (isWorkRefusal(error)) return refusalWords(error);
    throw error;
  }
}

/** A refusal of Start names the waits beside it, whose resets are time marks. */
function refusalWords(refusal: Error): string {
  return withTimeMarksWordedInUtc(refusal.message);
}

/**
 * The person in the session, as the Author of what an Office tool makes in their name: with the
 * user who asked them, for a call held for approval the user who allowed it, and the Shelf tool whose
 * question they work on, if any, so what they write is marked in Briefs (spec 2.19.1).
 */
export async function personInSession(
  people: SessionPeople,
  sessionId: string,
  allowedBy?: UserRef,
): Promise<PersonAuthor> {
  const roleKey = await people.personInSession(sessionId);
  if (roleKey === undefined) {
    throw new WorkToolRefused("The Office doesn't know whose session this is.");
  }
  const askedBy = await people.askedByInSession(sessionId);
  const afterTool = toolWrittenAfter();
  return {
    kind: "person",
    roleKey,
    ...(askedBy && { askedBy }),
    ...(allowedBy && { allowedBy: { userId: allowedBy.userId, name: allowedBy.name } }),
    ...(afterTool && { afterTool }),
  };
}

function isWorkRefusal(error: unknown): error is Error {
  return [
    IdeaRefused,
    InitiativeRefused,
    TaskRefused,
    WaitRefused,
    RoadmapRefused,
    AttachmentRefused,
    FireAlarmRefused,
    IdeaNotFound,
    InitiativeNotFound,
    TaskNotFound,
    RoadmapNotFound,
    AttachmentNotFound,
    ProjectNotFound,
    WorkToolRefused,
    ReadingRefused,
  ].some((refusal) => error instanceof refusal);
}
