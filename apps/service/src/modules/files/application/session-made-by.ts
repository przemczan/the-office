import type { MadeBy } from "../domain/files-space-events.js";
import type { AskedBy, UserMention } from "../domain/files-space-records.js";
import { FilesSpaceRefused } from "../domain/files-space-refused.js";
import type { SessionPeople } from "../ports/session-people.js";

/**
 * Who makes an Agent's change, as History records it: the session's person, with the user who
 * asked them, the user who allowed a held call, and the work the session is on; refused when
 * nobody keeps the session.
 */
export async function madeByInSession(
  people: SessionPeople,
  sessionId: string,
  allowedBy: UserMention | undefined,
): Promise<MadeBy> {
  const roleKey = await people.personInSession(sessionId);
  if (roleKey === undefined) {
    throw new FilesSpaceRefused(["The Office doesn't know whose session this is."]);
  }
  const asked = await people.askedByInSession(sessionId);
  const threadId = await people.threadInSession(sessionId);
  return {
    author: {
      kind: "person",
      roleKey,
      ...(asked && { askedBy: { userId: asked.userId, name: asked.name } }),
      ...(allowedBy && { allowedBy: { userId: allowedBy.userId, name: allowedBy.name } }),
    },
    askedBy: await workInSession(people, sessionId, threadId),
    ...(threadId !== undefined && { threadId }),
  };
}

/** The Task, the Initiative or the chat the session works on; null for a session no Thread has. */
async function workInSession(
  people: SessionPeople,
  sessionId: string,
  threadId: string | undefined,
): Promise<AskedBy | null> {
  const taskId = await people.taskInSession(sessionId);
  if (taskId !== undefined) return { kind: "task", id: taskId };
  const initiativeId = await people.initiativeInSession(sessionId);
  if (initiativeId !== undefined) return { kind: "initiative", id: initiativeId };
  return threadId === undefined ? null : { kind: "chat", id: threadId };
}
