import { Injectable, Logger, Optional, type OnApplicationBootstrap } from "@nestjs/common";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import { CARETAKER } from "../../people/index.js";
import type { MessageDraft } from "../domain/message.js";
import { ThreadRepository } from "../ports/thread-repository.js";
import { MADE_UP_ANSWERS, RECORDED_ANSWERS, type SampleAnswer } from "./sample-chat-answers.js";
import { ThreadService } from "./thread-service.js";

export const SAMPLE_CHAT_TITLE = "Sample: answers with drawn parts";

const OPENING =
  "This chat is a sample, put here because this is a test instance of The Office, where no model runs. The answers below were recorded earlier from real models, about made-up Tasks and Projects, so their links to Tasks lead nowhere. They show how drawn parts look in an answer: charts, stat cards, comparisons and lists of Tasks.";

const MADE_UP_FROM_HERE =
  "The recorded answers end here. The rest are made up by hand, for what the recorded ones don't show. Two are wrong on purpose: one stops half way, and one holds a part in the wrong shape.";

/**
 * A chat of sample answers with the Caretaker, the one person a fresh Office has, so whoever tries a
 * test instance sees drawn parts without a model. Only a test instance gets it, once, as the service
 * starts: never while the Caretaker's chat holds any other Thread, so a renamed one stays the one.
 */
@Injectable()
export class SampleChat implements OnApplicationBootstrap {
  private readonly logger = new Logger(SampleChat.name);

  constructor(
    private readonly threads: ThreadService,
    private readonly repository: ThreadRepository,
    @Optional() private readonly testInstance: OfficeTestInstance = OfficeTestInstance.OFF,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.testInstance.on) return;
    try {
      await this.seed();
    } catch (error) {
      this.logger.error("The sample chat wasn't made; the next start tries again.", error);
    }
  }

  private async seed(): Promise<void> {
    const threadId = await this.threadToFill();
    if (threadId !== undefined) await this.threads.log(threadId, sampleMessages());
  }

  /** A new Thread, or the one a start cut short left empty; undefined when there is nothing to do. */
  private async threadToFill(): Promise<string | undefined> {
    const [newest] = await this.repository.listIn({ kind: "chat", roleKey: CARETAKER });
    if (!newest) return (await this.threads.startInChat(CARETAKER, SAMPLE_CHAT_TITLE)).id;
    if (newest.title !== SAMPLE_CHAT_TITLE) return undefined;
    return (await this.repository.messages(newest.id)).length === 0 ? newest.id : undefined;
  }
}

function sampleMessages(): MessageDraft[] {
  return [
    said(OPENING),
    ...RECORDED_ANSWERS.flatMap(exchange),
    said(MADE_UP_FROM_HERE),
    ...MADE_UP_ANSWERS.flatMap(exchange),
  ];
}

function exchange({ asked, answer }: SampleAnswer): MessageDraft[] {
  return [{ kind: "user", text: asked, delivery: "delivered", writtenBy: null }, said(answer)];
}

function said(text: string): MessageDraft {
  return { kind: "person", roleKey: CARETAKER, text };
}
