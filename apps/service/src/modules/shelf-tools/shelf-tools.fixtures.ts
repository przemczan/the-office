import type { ProviderOverride } from "../../../test/test-application.js";
import { ShelfToolMentions } from "./adapters/conversations/shelf-tool-mentions.js";
import type { ToolRequest, ToolRequestAnswer } from "./domain/tool-call.js";
import { Internet, type RequestRules } from "./ports/internet.js";
import { OfficeFonts } from "./ports/office-fonts.js";
import { OperatedTabs } from "./ports/operated-tabs.js";
import { SessionMakers, type SessionMaker } from "./ports/session-makers.js";
import { ToolThreads, type ToolVersionMade } from "./ports/tool-threads.js";

export const CTO_CHAT = "0b0f7a52-6a3e-4f0c-9b1e-3f5a2f0c7d11";

/** The session "cto-session" is the CTO's, on Ann's word, in the chat Thread `CTO_CHAT`. */
export class CtosSession extends SessionMakers {
  mayUseWeb = true;

  makerIn(sessionId: string): Promise<SessionMaker | undefined> {
    return Promise.resolve(
      sessionId === "cto-session"
        ? {
            roleKey: "cto",
            askedBy: { userId: "user-ann", name: "Ann Lee" },
            threadId: CTO_CHAT,
            mayUseWeb: this.mayUseWeb,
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

/** Answers every request with its address, and keeps the rules each was sent under. */
export class EchoingInternet extends Internet {
  readonly sent: { readonly request: ToolRequest; readonly rules: RequestRules }[] = [];
  status = 200;

  send(request: ToolRequest, rules: RequestRules): Promise<ToolRequestAnswer> {
    this.sent.push({ request, rules });
    return Promise.resolve({
      status: this.status,
      headers: [["content-type", "text/plain"]],
      body: new TextEncoder().encode(request.address),
      address: request.address,
    });
  }
}

/** What stands in for Conversations, Page bridge, the internet and the fonts in a test of this module alone. */
export function shelfToolStandIns(
  chat = new CtosChat(),
  tabs = new SwitchedTabs(),
  internet: Internet = new EchoingInternet(),
  session = new CtosSession(),
): ProviderOverride[] {
  return [
    { provide: SessionMakers, useValue: session },
    { provide: ToolThreads, useValue: chat },
    { provide: OperatedTabs, useValue: tabs },
    { provide: Internet, useValue: internet },
    { provide: OfficeFonts, useValue: new NamedFonts() },
    { provide: ShelfToolMentions, useValue: {} },
  ];
}
