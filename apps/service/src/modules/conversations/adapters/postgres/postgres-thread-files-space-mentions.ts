import { Inject, Injectable } from "@nestjs/common";
import { eq, inArray, sql } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type {
  FilesSpaceEntryAddress,
  MentionAuthor,
  ThreadMentionRecord,
} from "../../domain/files-space-mention.js";
import type { UserRef } from "../../domain/user.js";
import { ThreadFilesSpaceMentions } from "../../ports/files-space-mentions.js";
import { threadFilesSpaceMentions } from "./files-space-mentions.schema.js";
import { decisions, threadMessages, threads } from "./threads.schema.js";

/** The Mentions of `thread_files_space_mentions`, joined with their message or Decision. */
@Injectable()
export class PostgresThreadFilesSpaceMentions extends ThreadFilesSpaceMentions {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async mentionsOf(entryIds: readonly string[]): Promise<readonly ThreadMentionRecord[]> {
    const ids = [...new Set(entryIds.filter((id) => UUID.test(id)))];
    if (ids.length === 0) return [];
    // One array parameter: a folder's whole subtree can pass Postgres's limit of bind parameters.
    const ofEntries = sql`${threadFilesSpaceMentions.entryId} = any(${`{${ids.join(",")}}`}::uuid[])`;
    const [inMessages, inDecisions] = await Promise.all([
      this.database
        .select({
          entryId: threadFilesSpaceMentions.entryId,
          threadId: threads.id,
          threadTitle: threads.title,
          kind: sql<string>`${threadMessages.body} ->> 'kind'`,
          writtenBy: sql<UserRef | null>`${threadMessages.body} -> 'writtenBy'`,
          roleKey: sql<string | null>`${threadMessages.body} ->> 'roleKey'`,
          at: threadMessages.at,
        })
        .from(threadFilesSpaceMentions)
        .innerJoin(threadMessages, eq(threadMessages.id, threadFilesSpaceMentions.threadMessageId))
        .innerJoin(threads, eq(threads.id, threadMessages.threadId))
        .where(ofEntries),
      this.database
        .select({
          entryId: threadFilesSpaceMentions.entryId,
          threadId: threads.id,
          threadTitle: threads.title,
          roleKey: decisions.roleKey,
          at: decisions.askedAt,
        })
        .from(threadFilesSpaceMentions)
        .innerJoin(decisions, eq(decisions.id, threadFilesSpaceMentions.decisionId))
        .innerJoin(threads, eq(threads.id, decisions.threadId))
        .where(ofEntries),
    ]);
    return [
      ...inMessages.map(({ kind, writtenBy, roleKey, ...row }) => ({
        ...row,
        author: messageAuthor(kind, writtenBy, roleKey),
      })),
      ...inDecisions.map(({ roleKey, ...row }) => ({
        ...row,
        author: roleKey === null ? OFFICE : { kind: "person" as const, roleKey },
      })),
    ];
  }

  async inDecisions(decisionIds: readonly string[]): Promise<readonly FilesSpaceEntryAddress[]> {
    if (decisionIds.length === 0) return [];
    return this.database
      .selectDistinct({
        filesSpaceId: threadFilesSpaceMentions.filesSpaceId,
        entryId: threadFilesSpaceMentions.entryId,
      })
      .from(threadFilesSpaceMentions)
      .where(inArray(threadFilesSpaceMentions.decisionId, [...decisionIds]));
  }
}

const OFFICE: MentionAuthor = { kind: "office" };

/** An id Postgres reads as a uuid; any other names no entry. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** As `mentionAuthorOf` reads a logged message, from the fields of its kept body. */
function messageAuthor(
  kind: string,
  writtenBy: UserRef | null,
  roleKey: string | null,
): MentionAuthor {
  if (kind === "user") return { kind: "user", user: writtenBy };
  return roleKey === null ? OFFICE : { kind: "person", roleKey };
}
