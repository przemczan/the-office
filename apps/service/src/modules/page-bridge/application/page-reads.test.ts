import type { PageRequest } from "../ports/page-bridge-link.js";
import { beforeEach, describe, expect, it } from "vitest";
import { PAGE_CONTENT_NOTICE, PAGE_RESULT_MAX_CHARACTERS } from "../domain/page-content.js";
import {
  ANN,
  BEN,
  FakeLink,
  OTHER_THREAD_ID,
  SESSION_ID,
  THREAD_ID,
  failureOf,
  pageBridgeTestbed,
  type PageBridgeTestbed,
} from "../page-bridge.fixtures.js";
import { PAGE_REQUEST_TIMEOUT_MS } from "./shared-tab-calls.js";

const CONSOLE: PageRequest = { kind: "read-console", params: {} };
const PAGE = { route: "/work", title: "Work", focus: null, outline: null };
const EMPTY_LIST = { items: [], remaining: 0, nextBefore: null };

/** Lets the read's awaited checks finish, so its request is sent. */
const flush = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

describe("PageReads", () => {
  let bed: PageBridgeTestbed;
  let link: FakeLink;
  let tabId: string;

  beforeEach(async () => {
    bed = pageBridgeTestbed();
    link = new FakeLink();
    const tab = await bed.tabs.start(ANN, { threadId: THREAD_ID, access: "read" });
    tabId = tab.id;
    bed.tabs.attach(tabId, link, ANN);
  });

  /** The page answers the request it was last sent. */
  const answerWith = (result: unknown): void => {
    const sent = link.requests.at(-1);
    if (!sent) throw new Error("nothing was sent");
    link.say({ type: "answer", requestId: sent.requestId, result });
  };

  it("sends the request to the shared tab and answers the wrapped result", async () => {
    const read = bed.reads.read(SESSION_ID, { kind: "read-page", params: {} });
    await flush();
    expect(link.requests).toHaveLength(1);
    expect(link.requests[0]?.request).toEqual({ kind: "read-page", params: {} });
    answerWith(PAGE);
    const text = await read;
    expect(text.startsWith(PAGE_CONTENT_NOTICE)).toBe(true);
    expect(text).toContain('"title":"Work"');
    expect(text.endsWith("</page-content>")).toBe(true);
  });

  it("caps a long answer", async () => {
    const read = bed.reads.read(SESSION_ID, CONSOLE);
    await flush();
    const items = Array.from({ length: 400 }, (_, i) => ({
      sequence: 400 - i,
      level: "log",
      at: "2026-01-01T00:00:00.000Z",
      message: "m".repeat(200),
    }));
    answerWith({ items, remaining: 0, nextBefore: null });
    const text = await read;
    const body = text.slice(text.indexOf("<page-content"));
    expect(body.length).toBeLessThan(PAGE_RESULT_MAX_CHARACTERS + 200);
    expect(text).toContain('"remaining":');
  });

  it("refuses an answer that isn't what the kind's schema says", async () => {
    const read = bed.reads.read(SESSION_ID, CONSOLE);
    await flush();
    answerWith({ nope: true });
    await expect(read).rejects.toThrow("wasn't in the form The Office expects");
  });

  it("refuses when the Authority doesn't allow Read the page", async () => {
    bed.authority.allowed = false;
    await expect(bed.reads.read(SESSION_ID, CONSOLE)).rejects.toThrow(
      "Your Authority doesn't allow",
    );
    await expect(bed.reads.tabsOf(SESSION_ID)).rejects.toThrow("Your Authority doesn't allow");
    expect(link.requests).toEqual([]);
  });

  it("refuses a session nobody keeps", async () => {
    await expect(bed.reads.read("unknown", CONSOLE)).rejects.toThrow(
      "Your Authority doesn't allow",
    );
  });

  it("refuses when no tab is shared with the session's Thread", async () => {
    bed.threads.sessions.set(SESSION_ID, OTHER_THREAD_ID);
    await expect(bed.reads.read(SESSION_ID, CONSOLE)).rejects.toThrow("No tab is shared");
  });

  it("refuses a session with no Thread", async () => {
    bed.threads.sessions.delete(SESSION_ID);
    await expect(bed.reads.read(SESSION_ID, CONSOLE)).rejects.toThrow("No tab is shared");
  });

  it("refuses a tab named that is shared with another Thread", async () => {
    bed.threads.sessions.set(SESSION_ID, OTHER_THREAD_ID);
    await expect(bed.reads.read(SESSION_ID, CONSOLE, tabId)).rejects.toThrow(
      "shared with another Thread",
    );
  });

  it("refuses a tab named that doesn't exist", async () => {
    await expect(bed.reads.read(SESSION_ID, CONSOLE, "nope")).rejects.toThrow("No tab is shared");
  });

  it("refuses when the Thread belongs to another user than the share's", async () => {
    bed.threads.owners.set(THREAD_ID, BEN.userId);
    await expect(bed.reads.read(SESSION_ID, CONSOLE)).rejects.toThrow("a user other than the one");
    expect(link.requests).toEqual([]);
  });

  it("refuses a Thread no user wrote in", async () => {
    bed.threads.owners.delete(THREAD_ID);
    await expect(bed.reads.read(SESSION_ID, CONSOLE)).rejects.toThrow("a user other than the one");
  });

  it("refuses when the tab's socket is closed (reconnecting)", async () => {
    link.close();
    await expect(bed.reads.read(SESSION_ID, CONSOLE)).rejects.toThrow("isn't connected now");
    expect(link.requests).toEqual([]);
  });

  it("refuses when several tabs are shared and none is named, and reads the named one", async () => {
    const second = new FakeLink();
    const tab2 = await bed.tabs.start(ANN, { threadId: THREAD_ID, access: "read" });
    bed.tabs.attach(tab2.id, second, ANN);
    await expect(bed.reads.read(SESSION_ID, CONSOLE)).rejects.toThrow("Several tabs are shared");

    const read = bed.reads.read(SESSION_ID, CONSOLE, tab2.id);
    await flush();
    const sent = second.requests[0];
    second.say({ type: "answer", requestId: sent?.requestId ?? "", result: EMPTY_LIST });
    await expect(read).resolves.toContain(PAGE_CONTENT_NOTICE);
    expect(link.requests).toEqual([]);
  });

  it("answers busy to a second read while one is in flight", async () => {
    const first = bed.reads.read(SESSION_ID, CONSOLE);
    await flush();
    await expect(bed.reads.read(SESSION_ID, CONSOLE)).rejects.toThrow("busy");
    answerWith(EMPTY_LIST);
    await first;
  });

  it("rejects the read when the session's turn is interrupted", async () => {
    const read = bed.reads.read(SESSION_ID, CONSOLE);
    await flush();
    const outcome = failureOf(read);
    bed.threads.stop.abort();
    expect(await outcome).toContain("interrupted");
  });

  it("lists the tabs of the session's Thread", async () => {
    const tabs = await bed.reads.tabsOf(SESSION_ID);
    expect(tabs.map((tab) => tab.id)).toEqual([tabId]);
  });

  it("leaves out another user's tab shared with the same Thread, listing and reading", async () => {
    const theirs = await bed.tabs.start(BEN, { threadId: THREAD_ID, access: "read" });
    const theirLink = new FakeLink();
    bed.tabs.attach(theirs.id, theirLink, BEN);

    expect((await bed.reads.tabsOf(SESSION_ID)).map((tab) => tab.id)).toEqual([tabId]);
    await expect(bed.reads.read(SESSION_ID, CONSOLE, theirs.id)).rejects.toThrow(
      "a user other than the one",
    );
    const read = bed.reads.read(SESSION_ID, CONSOLE);
    await flush();
    answerWith(EMPTY_LIST);
    await expect(read).resolves.toContain(PAGE_CONTENT_NOTICE);
    expect(theirLink.requests).toEqual([]);
  });

  describe("timeouts", () => {
    it("gives a tab 10 s to answer", async () => {
      const { vi } = await import("vitest");
      vi.useFakeTimers();
      try {
        const read = bed.reads.read(SESSION_ID, CONSOLE);
        const outcome = failureOf(read);
        await vi.advanceTimersByTimeAsync(PAGE_REQUEST_TIMEOUT_MS);
        expect(await outcome).toContain("didn't answer within 10 s");
      } finally {
        vi.useRealTimers();
      }
    });

    it("gives a performance sample its seconds plus 5 s", async () => {
      const { vi } = await import("vitest");
      vi.useFakeTimers();
      try {
        const read = bed.reads.read(SESSION_ID, {
          kind: "page-performance",
          params: { seconds: 4 },
        });
        const outcome = failureOf(read);
        await vi.advanceTimersByTimeAsync(8_999);
        await vi.advanceTimersByTimeAsync(1);
        expect(await outcome).toContain("didn't answer within 9 s");
      } finally {
        vi.useRealTimers();
      }
    });

    it("samples for half the longest sample when no seconds are given", async () => {
      const { vi } = await import("vitest");
      vi.useFakeTimers();
      try {
        const read = bed.reads.read(SESSION_ID, { kind: "page-performance", params: {} });
        const outcome = failureOf(read);
        await vi.advanceTimersByTimeAsync(10_000);
        expect(await outcome).toContain("didn't answer within 10 s");
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
