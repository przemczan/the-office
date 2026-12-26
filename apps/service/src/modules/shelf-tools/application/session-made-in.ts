import type { UserMention } from "../domain/shelf-tool.js";
import { ShelfToolRefused } from "../domain/shelf-tool-refused.js";
import type { SessionMakers } from "../ports/session-makers.js";
import type { MadeIn } from "./shelf-tools.js";

/**
 * Who an Agent's change is by: the session's person, with the user who asked them and the user who
 * allowed a held call; refused when nobody keeps the session.
 */
export async function madeInSession(
  makers: SessionMakers,
  sessionId: string,
  allowedBy: UserMention | undefined,
): Promise<MadeIn> {
  const maker = await makers.makerIn(sessionId);
  if (maker === undefined) {
    throw new ShelfToolRefused(["The Office doesn't know whose session this is."]);
  }
  const { roleKey, askedBy, threadId } = maker;
  return {
    author: {
      kind: "person",
      roleKey,
      ...(askedBy && { askedBy }),
      ...(allowedBy && { allowedBy: { userId: allowedBy.userId, name: allowedBy.name } }),
    },
    threadId: threadId ?? null,
  };
}
