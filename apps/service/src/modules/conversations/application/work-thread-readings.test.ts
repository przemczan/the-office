import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../test/test-application.js";
import { MCP_TOOL_DEFAULT_STAND_IN } from "../../people/index.fixtures.js";
import { RoleCards, sessionRole } from "../../people/index.js";
import { ContractDrawnPartsText } from "../adapters/http/contract-drawn-parts-text.js";
import { PostgresThreadRepository } from "../adapters/postgres/postgres-thread-repository.js";
import type { MessageDraft } from "../domain/message.js";
import { aProposedCard } from "../domain/proposal.fixtures.js";
import { logMessages } from "../domain/thread-changes.js";
import { aThread } from "../domain/thread.fixtures.js";
import type { Home, Thread } from "../domain/thread.js";
import { ANN_LEE } from "../domain/user.fixtures.js";
import { DrawnPartsText } from "../ports/drawn-parts-text.js";
import { ThreadRepository } from "../ports/thread-repository.js";
import { WorkThreadReadings } from "./work-thread-readings.js";

const DEVELOPER = `developer-${randomUUID()}`;
const AT = new Date("2032-08-01T09:00:00.000Z");

let app: INestApplication;
let readings: WorkThreadReadings;
let repository: ThreadRepository;

beforeAll(async () => {
  const card = aProposedCard({ name: "Jim", title: "Developer" });
  ({ app } = await startTestApplication({
    database: true,
    providers: [
      WorkThreadReadings,
      { provide: DrawnPartsText, useClass: ContractDrawnPartsText },
      { provide: ThreadRepository, useClass: PostgresThreadRepository },
      {
        provide: RoleCards,
        useValue: {
          find: (roleKey: string) =>
            Promise.resolve(sessionRole(roleKey, 1, card, MCP_TOOL_DEFAULT_STAND_IN)),
        } satisfies Pick<RoleCards, "find"> as unknown as RoleCards,
      },
    ],
  }));
  readings = app.get(WorkThreadReadings);
  repository = app.get(ThreadRepository);
});

afterAll(async () => {
  await app.close();
});

async function logged(home: Home, drafts: readonly MessageDraft[]): Promise<Thread> {
  const thread = aThread({ id: randomUUID(), home, roleKey: DEVELOPER });
  await repository.add(thread);
  const messages = drafts.map((draft) => ({
    ...draft,
    id: randomUUID(),
    threadId: thread.id,
    at: AT,
  }));
  await repository.update(thread.id, (current) => logMessages(current, messages, AT));
  return thread;
}

const said = (text: string): MessageDraft => ({ kind: "person", roleKey: DEVELOPER, text });
const SAID: readonly MessageDraft[] = [
  { kind: "user", text: "Why did it fail?", delivery: "delivered", writtenBy: ANN_LEE },
  { kind: "tool-activity", roleKey: DEVELOPER, tool: "Bash", summary: "cat .env" },
  { kind: "refusal", roleKey: DEVELOPER, tool: "Bash", reason: "Not allowed." },
  {
    kind: "stage-session-restarted",
    contextTokens: 1,
    handoverNotePassedOn: true,
    brief: "The Brief.",
  },
  said("A missing import."),
  { kind: "handover-note", roleKey: DEVELOPER, text: "Fixed." },
];

describe("WorkThreadReadings", () => {
  it("lists the Threads of a Task or an Initiative, each with its person", async () => {
    const home: Home = { kind: "task", taskId: randomUUID() };
    const { id } = await logged(home, SAID);
    await expect(readings.threadsOn(home)).resolves.toMatchObject([
      { id, home, person: "Jim, the Developer" },
    ]);
    await expect(
      readings.threadsOn({ kind: "initiative", initiativeId: randomUUID() }),
    ).resolves.toEqual([]);
  });

  it("reads what was said a page at a time, without the tool calls and the session's lines", async () => {
    const { id } = await logged({ kind: "initiative", initiativeId: randomUUID() }, SAID);
    const first = await readings.messagesOf(id, undefined, 2);
    expect(first).toMatchObject({
      messages: [
        { writtenBy: "the user Ann Lee", text: "Why did it fail?", at: AT },
        { writtenBy: "Jim, the Developer", text: "A missing import." },
      ],
      more: true,
    });
    await expect(readings.messagesOf(id, first?.messages[1]?.id, 2)).resolves.toMatchObject({
      messages: [{ text: "Handover note: Fixed." }],
      more: false,
    });
    await expect(readings.messagesOf(id, randomUUID(), 2)).resolves.toBeUndefined();
  });

  it("answers a chat's and an Experiment's Thread as an unknown one", async () => {
    const homes: readonly Home[] = [
      { kind: "chat", roleKey: DEVELOPER },
      { kind: "experiment", experimentId: randomUUID() },
    ];
    const ids: string[] = [randomUUID()];
    for (const home of homes) ids.push((await logged(home, [said("Private.")])).id);
    for (const id of ids) {
      await expect(readings.homeOf(id)).resolves.toBeUndefined();
      await expect(readings.messagesOf(id, undefined, 10)).resolves.toBeUndefined();
    }
  });
});
