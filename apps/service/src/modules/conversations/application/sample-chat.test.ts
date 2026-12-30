import { drawnBlocksOf, endsInsideDrawnBlock } from "@the-office/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../test/test-database.js";
import { EventsModule } from "../../../platform/events/events.module.js";
import { OfficeTestInstanceModule } from "../../../platform/test-instance/office-test-instance.module.js";
import { MCP_TOOL_DEFAULT_STAND_IN } from "../../people/index.fixtures.js";
import { CARETAKER, RoleCards, sessionRole } from "../../people/index.js";
import { PostgresThreadRepository } from "../adapters/postgres/postgres-thread-repository.js";
import type { Message } from "../domain/message.js";
import { aProposedCard } from "../domain/proposal.fixtures.js";
import type { Thread } from "../domain/thread.js";
import { ThreadRepository } from "../ports/thread-repository.js";
import { SAMPLE_CHAT_TITLE, SampleChat } from "./sample-chat.js";
import { MADE_UP_ANSWERS, RECORDED_ANSWERS } from "./sample-chat-answers.js";
import { ThreadService } from "./thread-service.js";

interface ChatThread {
  readonly thread: Thread;
  readonly messages: readonly Message[];
}

// Its own: the Caretaker's chat in the shared one holds other tests' Threads.
let database: FreshTestDatabase;

beforeAll(async () => {
  database = await freshTestDatabase();
});

afterAll(async () => {
  await database.drop();
});

/** Starts and stops the service once; the Caretaker's chat after `whileUp`, before it stops. */
async function chatAfterAStart({
  testInstance,
  caretakerHired = true,
  whileUp = () => Promise.resolve(),
}: {
  readonly testInstance: boolean;
  readonly caretakerHired?: boolean;
  readonly whileUp?: (threads: ThreadService, chat: readonly Thread[]) => Promise<unknown>;
}): Promise<ChatThread[]> {
  const card = aProposedCard({ name: "Sam", title: "Caretaker" });
  const { app } = await startTestApplication({
    database: { url: database.url },
    imports: [EventsModule, OfficeTestInstanceModule.forRoot(testInstance)],
    providers: [
      SampleChat,
      ThreadService,
      { provide: ThreadRepository, useClass: PostgresThreadRepository },
      {
        provide: RoleCards,
        useValue: {
          find: (roleKey: string) =>
            Promise.resolve(
              caretakerHired ? sessionRole(roleKey, 1, card, MCP_TOOL_DEFAULT_STAND_IN) : undefined,
            ),
        } satisfies Pick<RoleCards, "find"> as unknown as RoleCards,
      },
    ],
  });
  try {
    const repository = app.get(ThreadRepository);
    const chat = { kind: "chat", roleKey: CARETAKER } as const;
    await whileUp(app.get(ThreadService), await repository.listIn(chat));
    const threads = await repository.listIn(chat);
    return await Promise.all(
      threads.map(async (thread) => ({
        thread,
        messages: await repository.messages(thread.id),
      })),
    );
  } finally {
    await app.close();
  }
}

describe("the sample chat", () => {
  it("is made once, on a test instance alone, and a failure never stops the start", async () => {
    await expect(chatAfterAStart({ testInstance: false })).resolves.toEqual([]);
    await expect(chatAfterAStart({ testInstance: true, caretakerHired: false })).resolves.toEqual(
      [],
    );

    const first = await chatAfterAStart({ testInstance: true });
    expect(first).toHaveLength(1);
    expect(first[0]?.thread).toMatchObject({
      title: SAMPLE_CHAT_TITLE,
      state: "waiting",
      session: undefined,
    });
    expect(first[0]?.messages).toHaveLength(
      2 + 2 * (RECORDED_ANSWERS.length + MADE_UP_ANSWERS.length),
    );
    expect(first[0]?.messages[0]).toMatchObject({
      kind: "person",
      text: expect.stringContaining("no model runs") as string,
    });
    const last = first[0]?.messages.at(-1);
    expect(last?.kind === "person" && endsInsideDrawnBlock(last.text)).toBe(false);

    await expect(chatAfterAStart({ testInstance: true })).resolves.toEqual(first);
    const renamed = await chatAfterAStart({
      testInstance: true,
      whileUp: (threads, [thread]) => threads.rename(thread!.id, "Charts"),
    });
    await expect(chatAfterAStart({ testInstance: true })).resolves.toEqual(renamed);
  });

  it("fills the Thread a start cut short left empty", async () => {
    const own = database;
    database = await freshTestDatabase();
    try {
      const [empty] = await chatAfterAStart({
        testInstance: false,
        whileUp: (threads) => threads.startInChat(CARETAKER, SAMPLE_CHAT_TITLE),
      });
      const filled = await chatAfterAStart({ testInstance: true });

      expect(empty?.messages).toEqual([]);
      expect(filled.map(({ thread }) => thread.id)).toEqual([empty?.thread.id]);
      expect(filled[0]?.messages).not.toEqual([]);
    } finally {
      await database.drop();
      database = own;
    }
  });
});

const blocksOf = ({ answer }: { readonly answer: string }) => drawnBlocksOf(answer);

describe("the sample answers", () => {
  it("draw every recorded block", () => {
    const blocks = RECORDED_ANSWERS.flatMap(blocksOf);

    expect(RECORDED_ANSWERS).toHaveLength(10);
    expect(blocks).not.toEqual([]);
    expect(blocks.filter(({ state }) => state !== "drawn")).toEqual([]);
  });

  it("draw every made-up block but the one cut short and the one in the wrong shape", () => {
    const faults = MADE_UP_ANSWERS.filter((sample) =>
      blocksOf(sample).some(({ state }) => state === "wrong"),
    );

    expect(MADE_UP_ANSWERS.every((sample) => blocksOf(sample).length === 1)).toBe(true);
    expect(faults.map(({ asked }) => asked)).toEqual([
      "Show an answer that stops half way.",
      "Show a part in the wrong shape.",
    ]);
    expect(faults.map(({ answer }) => endsInsideDrawnBlock(answer))).toEqual([true, false]);
    // The one cut short is no JSON, so it has no text to show; the other has.
    expect(
      faults.flatMap(blocksOf).map((block) => block.state === "wrong" && block.text !== undefined),
    ).toEqual([false, true]);
  });

  it("show every part and every kind of chart", () => {
    const parts = [...RECORDED_ANSWERS, ...MADE_UP_ANSWERS]
      .flatMap(blocksOf)
      .flatMap((block) => (block.state === "drawn" ? [block.part] : []));

    expect(new Set(parts.map(({ part }) => part))).toEqual(
      new Set(["chart", "stat-cards", "comparison", "task-list"]),
    );
    expect(new Set(parts.flatMap((part) => (part.part === "chart" ? [part.kind] : [])))).toEqual(
      new Set(["bar", "stacked-bar", "line", "donut"]),
    );
  });
});
