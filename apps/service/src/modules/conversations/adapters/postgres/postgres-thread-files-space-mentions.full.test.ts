import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { eq, or } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { ThreadLinkedFrom } from "../../application/thread-linked-from.js";
import type { Message } from "../../domain/message.js";
import type { Thread } from "../../domain/thread.js";
import { logMessages, openDecision } from "../../domain/thread-changes.js";
import { aThread, aUserMessage } from "../../domain/thread.fixtures.js";
import { ThreadFilesSpaceMentions } from "../../ports/files-space-mentions.js";
import { threadFilesSpaceMentions } from "./files-space-mentions.schema.js";
import { PostgresThreadFilesSpaceMentions } from "./postgres-thread-files-space-mentions.js";
import { PostgresThreadRepository } from "./postgres-thread-repository.js";

let app: INestApplication;
let repository: PostgresThreadRepository;
let mentions: ThreadFilesSpaceMentions;
let linkedFrom: ThreadLinkedFrom;
let database: Database;

beforeAll(async () => {
  ({ app } = await startTestApplication({
    database: true,
    providers: [
      PostgresThreadRepository,
      { provide: ThreadFilesSpaceMentions, useClass: PostgresThreadFilesSpaceMentions },
      ThreadLinkedFrom,
    ],
  }));
  repository = app.get(PostgresThreadRepository);
  mentions = app.get(ThreadFilesSpaceMentions);
  linkedFrom = app.get(ThreadLinkedFrom);
  database = app.get(DATABASE);
});

afterAll(async () => {
  await app.close();
});

const AT = new Date("2026-10-25T10:00:00.000Z");

function fileLink(filesSpaceId: string, entryId: string): string {
  return `[report.pdf](/files-spaces/${filesSpaceId}/files/${entryId})`;
}

function folderLink(filesSpaceId: string, entryId: string): string {
  return `http://office.example/files-spaces/${filesSpaceId}/folders/${entryId}`;
}

async function aThreadOfItsOwn(fields: Partial<Thread> = {}): Promise<Thread> {
  const roleKey = `role-${randomUUID()}`;
  const thread = aThread({ id: randomUUID(), home: { kind: "chat", roleKey }, roleKey, ...fields });
  await repository.add(thread);
  return thread;
}

async function log(thread: Thread, messages: readonly Message[]): Promise<Thread> {
  const { thread: logged } = await repository.update(thread.id, (current) =>
    logMessages(current, messages, AT),
  );
  return logged;
}

function rowsOf(messageId: string | undefined, decisionId: string | undefined) {
  return database
    .select({
      filesSpaceId: threadFilesSpaceMentions.filesSpaceId,
      entryId: threadFilesSpaceMentions.entryId,
    })
    .from(threadFilesSpaceMentions)
    .where(
      or(
        eq(threadFilesSpaceMentions.threadMessageId, messageId ?? randomUUID()),
        eq(threadFilesSpaceMentions.decisionId, decisionId ?? randomUUID()),
      ),
    );
}

describe("Mentions of files and folders in Threads", () => {
  it("are written with the message that mentions them, each entry once", async () => {
    const thread = await aThreadOfItsOwn();
    const [space, file, folder] = [randomUUID(), randomUUID(), randomUUID()];
    const said = aUserMessage(
      thread,
      `See ${fileLink(space, file)} and ${folderLink(space, folder)}, again ${fileLink(space, file)}. A path /reports/q3.pdf is text.`,
    );
    const person: Message = {
      kind: "person",
      id: randomUUID(),
      threadId: thread.id,
      at: AT,
      roleKey: thread.roleKey,
      text: `Read ${fileLink(space, file)}.`,
    };

    await log(thread, [said, person]);

    await expect(rowsOf(said.id, undefined)).resolves.toEqual([
      { filesSpaceId: space, entryId: file },
      { filesSpaceId: space, entryId: folder },
    ]);
    await expect(rowsOf(person.id, undefined)).resolves.toEqual([
      { filesSpaceId: space, entryId: file },
    ]);
  });

  it("are written with a Decision's context, once however often the Decision is saved", async () => {
    const thread = await aThreadOfItsOwn({ home: { kind: "task", taskId: randomUUID() } });
    const [space, file] = [randomUUID(), randomUUID()];
    const decisionId = randomUUID();

    const { thread: waiting } = await repository.update(thread.id, (current) =>
      openDecision(current, {
        id: decisionId,
        askedAt: AT,
        context: `Is ${fileLink(space, file)} the right one?`,
        questions: [{ kind: "open", question: "Which file?" }],
      }),
    );
    await log(waiting, [aUserMessage(waiting, "Hi")]);

    await expect(rowsOf(undefined, decisionId)).resolves.toEqual([
      { filesSpaceId: space, entryId: file },
    ]);
    await expect(mentions.inDecisions([decisionId])).resolves.toEqual([
      { filesSpaceId: space, entryId: file },
    ]);
  });

  it("are not written when the change they come with fails", async () => {
    const thread = await aThreadOfItsOwn({ home: { kind: "task", taskId: randomUUID() } });
    const [space, file] = [randomUUID(), randomUUID()];
    const taken = aUserMessage(thread, "First");
    await log(thread, [taken]);
    const decisionId = randomUUID();
    const repeated = { ...aUserMessage(thread, `Again ${fileLink(space, file)}`), id: taken.id };

    await expect(
      repository.update(thread.id, (current) => {
        const opened = openDecision(current, {
          id: decisionId,
          askedAt: AT,
          context: `See ${fileLink(space, file)}.`,
          questions: [{ kind: "open", question: "Which?" }],
        });
        // The message's id is taken, so its insert fails after the Decision's Mentions.
        return { ...opened, logged: [...opened.logged, repeated] };
      }),
    ).rejects.toThrow(/thread_messages/);

    await expect(rowsOf(undefined, decisionId)).resolves.toEqual([]);
  });

  it("list each Thread linking an entry once, by its first Mention, and count them", async () => {
    const [space, file, other] = [randomUUID(), randomUUID(), randomUUID()];
    const chat = await aThreadOfItsOwn();
    const first = { ...aUserMessage(chat, `Look at ${fileLink(space, file)}`), at: AT };
    const later = {
      ...aUserMessage(chat, `And ${fileLink(space, file)}, ${fileLink(space, other)}`),
      at: new Date("2026-10-25T11:00:00.000Z"),
    };
    const titled = await log(chat, [first, later]);
    const onTask = await aThreadOfItsOwn({
      home: { kind: "task", taskId: randomUUID() },
      title: "Fix the export",
    });
    await repository.update(onTask.id, (current) =>
      openDecision(current, {
        id: randomUUID(),
        askedAt: new Date("2026-10-26T09:00:00.000Z"),
        context: fileLink(space, file),
        questions: [{ kind: "open", question: "Keep it?" }],
      }),
    );

    await expect(linkedFrom.linkedFrom(file)).resolves.toEqual({
      places: [
        {
          kind: "thread",
          id: onTask.id,
          title: "Fix the export",
          as: "mention",
          by: `the person in the Role ${onTask.roleKey}`,
          at: new Date("2026-10-26T09:00:00.000Z"),
        },
        {
          kind: "thread",
          id: chat.id,
          title: titled.title,
          as: "mention",
          by: "the user Ann Lee",
          at: AT,
        },
      ],
      total: 2,
    });
    await expect(linkedFrom.linkedFrom(randomUUID())).resolves.toEqual({
      places: [],
      total: 0,
    });
    const linking = await linkedFrom.placesLinking([file, other]);
    expect(linking).toHaveLength(3);
    expect(linking).toEqual(
      expect.arrayContaining([
        { entryId: file, place: { kind: "thread", id: chat.id } },
        { entryId: other, place: { kind: "thread", id: chat.id } },
        { entryId: file, place: { kind: "thread", id: onTask.id } },
      ]),
    );
    await expect(linkedFrom.placesLinking([randomUUID()])).resolves.toEqual([]);
  });
});
