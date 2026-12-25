import type { Thread } from "@the-office/contracts";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendMessage } from "../../api/conversations.ts";
import {
  aThread,
  showComposer,
  stubObjectUrls,
  THREAD_ID,
  type ShownComposer,
} from "./composer-images.fixtures.tsx";
import { draftMentioning } from "./thread-drafts.tsx";

// Only the message box matters here: the lines around it read the service on their own.
vi.mock("../fire-alarm/alarm-note.tsx", () => ({ AlarmNote: (): ReactNode => null }));
vi.mock("../sub-agents-and-processes/sub-agents-and-processes-line.tsx", () => ({
  SubAgentsAndProcessesLine: (): ReactNode => null,
}));
vi.mock("./context-reading.tsx", () => ({
  SessionRow: (): ReactNode => null,
  ContextReading: (): ReactNode => null,
}));
vi.mock("./context-reading-words.ts", () => ({ threadReadingLook: () => ({}) }));
vi.mock("../../api/conversations.ts", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  sendMessage: vi.fn<typeof sendMessage>(),
}));

const PATH = "/servers/5b0e8a52-6a51-4c1e-9d3f-0f4a4a7f2b11";
const MENTIONING = draftMentioning({ label: "home-server", path: PATH });

let shown: ShownComposer | undefined;

beforeEach(() => {
  stubObjectUrls();
  vi.mocked(sendMessage).mockReset();
  vi.mocked(sendMessage).mockResolvedValue(aThread() as Thread);
});

afterEach(() => {
  shown?.unmount();
  shown = undefined;
});

describe("a draft waiting with its Mention", () => {
  it("shows the name, not the link, with the caret after it, and sends the link", async () => {
    shown = showComposer(aThread(), MENTIONING);
    expect(shown.field().value).toBe("@home-server ");
    expect(shown.field().selectionStart).toBe("@home-server ".length);

    shown.type("@home-server is slow");
    expect(sendMessage).not.toHaveBeenCalled();
    await shown.send();

    expect(sendMessage).toHaveBeenCalledWith(
      THREAD_ID,
      expect.objectContaining({ text: `[@home-server](${PATH}) is slow` }),
    );
  });

  it("keeps the Mention when the chat closes and opens again before sending", async () => {
    shown = showComposer(aThread(), MENTIONING);
    shown.type("@home-server is slow");

    shown.reopen();
    expect(shown.field().value).toBe("@home-server is slow");
    await shown.send();

    expect(sendMessage).toHaveBeenCalledWith(
      THREAD_ID,
      expect.objectContaining({ text: `[@home-server](${PATH}) is slow` }),
    );
  });
});
