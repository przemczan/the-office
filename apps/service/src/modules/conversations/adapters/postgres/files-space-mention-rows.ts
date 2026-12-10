import { filesSpaceEntryLinksIn } from "@the-office/contracts";
import type { Decision } from "../../domain/decision.js";
import { mentioningTextOf } from "../../domain/files-space-mention.js";
import type { Message } from "../../domain/message.js";
import type { threadFilesSpaceMentions } from "./files-space-mentions.schema.js";

type MentionRow = typeof threadFilesSpaceMentions.$inferInsert;

/** The Mentions of files and folders in logged messages, each entry once per message. */
export function mentionRowsOfMessages(messages: readonly Message[]): MentionRow[] {
  return messages.flatMap((message) => {
    const text = mentioningTextOf(message);
    if (text === undefined) return [];
    return filesSpaceEntryLinksIn(text).map(({ filesSpaceId, entryId }) => ({
      threadMessageId: message.id,
      filesSpaceId,
      entryId,
    }));
  });
}

/** The Mentions of files and folders in a Decision's context, each entry once. */
export function mentionRowsOfDecision({ id, context }: Decision): MentionRow[] {
  return filesSpaceEntryLinksIn(context).map(({ filesSpaceId, entryId }) => ({
    decisionId: id,
    filesSpaceId,
    entryId,
  }));
}
