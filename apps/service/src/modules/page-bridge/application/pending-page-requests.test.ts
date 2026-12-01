import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PAGE_CONTENT_NOTICE } from "../domain/page-content.js";
import { failureOf } from "../page-bridge.fixtures.js";
import { PendingPageRequests } from "./pending-page-requests.js";

describe("PendingPageRequests", () => {
  let pending: PendingPageRequests;
  let sent: string[];
  const send = (requestId: string): void => void sent.push(requestId);

  beforeEach(() => {
    vi.useFakeTimers();
    pending = new PendingPageRequests();
    sent = [];
  });
  afterEach(() => vi.useRealTimers());

  it("resolves with the page's answer to the request it sent", async () => {
    const asked = pending.ask("tab", send, 10_000);
    pending.answer("tab", sent[0] ?? "", { result: { ok: true } });
    await expect(asked).resolves.toEqual({ ok: true });
  });

  it("rejects with the problem the page answers with, wrapped as page content", async () => {
    const asked = pending.ask("tab", send, 10_000);
    pending.answer("tab", sent[0] ?? "", { problem: "no such element" });
    const message = await failureOf(asked);
    expect(message).toContain("The page couldn't answer:");
    expect(message).toContain(PAGE_CONTENT_NOTICE);
    expect(message).toMatch(/<page-content[^>]*>\nno such element\n<\/page-content>/);
  });

  it("caps a long problem, as a script's error can hold anything on the page", async () => {
    const asked = pending.ask("tab", send, 10_000);
    pending.answer("tab", sent[0] ?? "", { problem: "x".repeat(50_000) });
    const message = await failureOf(asked);
    expect(message.length).toBeLessThan(3_000);
    expect(message).toContain("[cut at 2000 characters]");
  });

  it("ignores an answer to another request id", async () => {
    const asked = pending.ask("tab", send, 10_000);
    pending.answer("tab", "someone-else", { result: 1 });
    pending.answer("tab", sent[0] ?? "", { result: 2 });
    await expect(asked).resolves.toBe(2);
  });

  it("times out after the given time, naming the seconds", async () => {
    const asked = pending.ask("tab", send, 10_000);
    const outcome = failureOf(asked);
    await vi.advanceTimersByTimeAsync(9_999);
    await vi.advanceTimersByTimeAsync(1);
    expect(await outcome).toContain("didn't answer within 10 s");
  });

  it("frees the tab after a timeout", async () => {
    const first = pending.ask("tab", send, 1_000);
    const outcome = failureOf(first);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await outcome).toContain("didn't answer");
    const second = pending.ask("tab", send, 1_000);
    pending.answer("tab", sent[1] ?? "", { result: "again" });
    await expect(second).resolves.toBe("again");
  });

  it("rejects every pending request with 'the tab closed' when its tab goes", async () => {
    const one = pending.ask("tab-1", send, 10_000);
    const two = pending.ask("tab-2", send, 10_000);
    const closed = failureOf(one);
    pending.rejectAll("tab-1");
    pending.answer("tab-2", sent[1] ?? "", { result: "fine" });
    expect(await closed).toContain("The tab closed before it answered");
    await expect(two).resolves.toBe("fine");
  });

  it("answers busy to a second concurrent request on the same tab", async () => {
    const first = pending.ask("tab", send, 10_000);
    await expect(pending.ask("tab", send, 10_000)).rejects.toThrow("busy");
    expect(sent).toHaveLength(1);
    pending.answer("tab", sent[0] ?? "", { result: 1 });
    await expect(first).resolves.toBe(1);
  });

  it("rejects when the calling session's turn is interrupted", async () => {
    const controller = new AbortController();
    const asked = pending.ask("tab", send, 10_000, controller.signal);
    const outcome = failureOf(asked);
    controller.abort();
    expect(await outcome).toContain("The request was interrupted.");
    // The tab is free again, and the stale answer is ignored.
    pending.answer("tab", sent[0] ?? "", { result: 1 });
    const next = pending.ask("tab", send, 10_000);
    pending.answer("tab", sent[1] ?? "", { result: 2 });
    await expect(next).resolves.toBe(2);
  });

  it("refuses at once when the signal was already aborted, sending nothing", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(pending.ask("tab", send, 10_000, controller.signal)).rejects.toThrow(
      "interrupted",
    );
    expect(sent).toEqual([]);
  });

  it("rejects when sending fails, and frees the tab", async () => {
    await expect(
      pending.ask(
        "tab",
        () => {
          throw new Error("socket gone");
        },
        10_000,
      ),
    ).rejects.toThrow("The tab closed before it answered");
    const next = pending.ask("tab", send, 10_000);
    pending.answer("tab", sent[0] ?? "", { result: 1 });
    await expect(next).resolves.toBe(1);
  });
});
