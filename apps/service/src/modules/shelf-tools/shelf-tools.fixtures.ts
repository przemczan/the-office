import type { ProviderOverride } from "../../../test/test-application.js";
import { ShelfToolMentions } from "./adapters/conversations/shelf-tool-mentions.js";
import { OfficeFonts } from "./ports/office-fonts.js";
import { OperatedTabs } from "./ports/operated-tabs.js";
import { SessionMakers, type SessionMaker } from "./ports/session-makers.js";
import { ToolThreads, type ToolVersionMade } from "./ports/tool-threads.js";

export const CTO_CHAT = "0b0f7a52-6a3e-4f0c-9b1e-3f5a2f0c7d11";

/** The session "cto-session" is the CTO's, on Ann's word, in the chat Thread `CTO_CHAT`. */
export class CtosSession extends SessionMakers {
  makerIn(sessionId: string): Promise<SessionMaker | undefined> {
    return Promise.resolve(
      sessionId === "cto-session"
        ? {
            roleKey: "cto",
            askedBy: { userId: "user-ann", name: "Ann Lee" },
            threadId: CTO_CHAT,
          }
        : undefined,
    );
  }
}

export class CtosChat extends ToolThreads {
  readonly cards: ToolVersionMade[] = [];

  chatOf(threadId: string): Promise<string | undefined> {
    return Promise.resolve(threadId === CTO_CHAT ? "cto" : undefined);
  }

  postVersion(_sessionId: string, made: ToolVersionMade): Promise<void> {
    this.cards.push(made);
    return Promise.resolve();
  }
}

export class SwitchedTabs extends OperatedTabs {
  operated = false;

  isOperated(): boolean {
    return this.operated;
  }
}

class NamedFonts extends OfficeFonts {
  read(font: string): Promise<Uint8Array> {
    return Promise.resolve(new TextEncoder().encode(font));
  }
}

/** What stands in for Conversations, Page bridge and the fonts in a test of this module alone. */
export function shelfToolStandIns(
  chat = new CtosChat(),
  tabs = new SwitchedTabs(),
): ProviderOverride[] {
  return [
    { provide: SessionMakers, useValue: new CtosSession() },
    { provide: ToolThreads, useValue: chat },
    { provide: OperatedTabs, useValue: tabs },
    { provide: OfficeFonts, useValue: new NamedFonts() },
    { provide: ShelfToolMentions, useValue: {} },
  ];
}
