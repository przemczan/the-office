import { beforeEach, describe, expect, it } from "vitest";
import type { DomainEvent } from "../../../platform/events/domain-event.js";
import { SHARED_TAB_RECONNECT_MS } from "../domain/shared-tab.js";
import { SharedTabNotFound } from "../domain/page-bridge-refused.js";
import { SharedTabEnded, SharedTabStarted } from "../domain/shared-tab-events.js";
import {
  ANN,
  BEN,
  FakeLink,
  OTHER_THREAD_ID,
  THREAD_ID,
  failureOf,
  pageBridgeTestbed,
  type PageBridgeTestbed,
} from "../page-bridge.fixtures.js";

const operatingShare = (bed: PageBridgeTestbed) =>
  bed.tabs.start(ANN, { threadId: THREAD_ID, access: "read-and-write", route: "/work" });

describe("SharedTabs", () => {
  let bed: PageBridgeTestbed;
  let events: DomainEvent[];

  beforeEach(() => {
    bed = pageBridgeTestbed();
    events = [];
    bed.events.subscribeToEveryEvent((event) => void events.push(event));
  });

  const start = () => bed.tabs.start(ANN, { threadId: THREAD_ID, access: "read", route: "/work" });
  const ended = () =>
    events.filter((event): event is SharedTabEnded => event instanceof SharedTabEnded);

  describe("start", () => {
    it("shares the user's tab with a shareable Thread, waiting for its socket", async () => {
      const tab = await start();
      expect(tab).toMatchObject({
        userId: ANN.userId,
        signedInDeviceId: ANN.signedInDeviceId,
        thread: { id: THREAD_ID, kind: "chat" },
        route: "/work",
        state: "reconnecting",
      });
      expect(bed.tabs.find(tab.id)).toEqual(tab);
      expect(bed.tabs.listOf(ANN.userId)).toEqual([tab]);
      expect(bed.tabs.listOf(BEN.userId)).toEqual([]);
      expect(events.some((event) => event instanceof SharedTabStarted)).toBe(true);
    });

    it("refuses a Thread that may not be shared with", async () => {
      await expect(
        bed.tabs.start(ANN, { threadId: "00000000-0000-4000-8000-0000000000ff", access: "read" }),
      ).rejects.toThrow("A tab can be shared with a person's chat");
    });

    it("shares with operate access when the user chose it", async () => {
      const tab = await bed.tabs.start(ANN, { threadId: THREAD_ID, access: "read-and-write" });
      expect(tab.access).toBe("read-and-write");
      expect(events.find((event) => event instanceof SharedTabStarted)).toMatchObject({
        access: "read-and-write",
      });
    });
  });

  describe("attach", () => {
    it("opens the share for the same user on the same signed-in device", async () => {
      const tab = await start();
      const link = new FakeLink();
      bed.tabs.attach(tab.id, link, ANN);
      expect(bed.tabs.linkOf(tab.id)).toBe(link);
      expect(bed.tabs.find(tab.id)?.state).toBe("open");
      expect(link.endedWith).toEqual([]);
    });

    it("refuses another user, and another device of the same user, closing their socket", async () => {
      const tab = await start();
      const other = new FakeLink();
      const otherDevice = new FakeLink();
      bed.tabs.attach(tab.id, other, BEN);
      bed.tabs.attach(tab.id, otherDevice, { ...ANN, signedInDeviceId: "device-9" });
      expect(other.endedWith).toEqual(["There is no such shared tab."]);
      expect(otherDevice.endedWith).toEqual(["There is no such shared tab."]);
      expect(bed.tabs.linkOf(tab.id)).toBeUndefined();
    });

    it("refuses a share that doesn't exist", () => {
      const link = new FakeLink();
      bed.tabs.attach("nope", link, ANN);
      expect(link.endedWith).toHaveLength(1);
    });

    it("lets a new socket take over from an older open one, failing its request", async () => {
      const tab = await start();
      const older = new FakeLink();
      const newer = new FakeLink();
      bed.tabs.attach(tab.id, older, ANN);
      const asked = bed.pending.ask(tab.id, () => undefined, 10_000);
      const outcome = failureOf(asked);
      bed.tabs.attach(tab.id, newer, ANN);
      expect(await outcome).toContain("The tab closed");
      expect(older.taken).toBe(1);
      expect(bed.tabs.linkOf(tab.id)).toBe(newer);
    });

    it("keeps the route and title the page says", async () => {
      const tab = await start();
      const link = new FakeLink();
      bed.tabs.attach(tab.id, link, ANN);
      link.say({ type: "hello", route: "/a", title: "A" });
      link.say({ type: "pageChanged", route: "/b", title: "B" });
      expect(bed.tabs.find(tab.id)).toMatchObject({ route: "/b", pageTitle: "B" });
    });
  });

  describe("the reconnect window", () => {
    it("keeps the share when its socket closes, and ends it after 30 s", async () => {
      const tab = await start();
      const link = new FakeLink();
      bed.tabs.attach(tab.id, link, ANN);
      link.close();
      expect(bed.tabs.find(tab.id)?.state).toBe("reconnecting");
      expect(bed.tabs.linkOf(tab.id)).toBeUndefined();

      await bed.schedule.advanceBy(SHARED_TAB_RECONNECT_MS - 1);
      expect(bed.tabs.find(tab.id)).toBeDefined();
      expect(ended()).toEqual([]);

      await bed.schedule.advanceBy(1);
      expect(bed.tabs.find(tab.id)).toBeUndefined();
      expect(ended()).toHaveLength(1);
      expect(ended()[0]).toMatchObject({
        sharedTabId: tab.id,
        userId: ANN.userId,
        threadId: THREAD_ID,
        why: "tab-closed",
      });
    });

    it("ends a share whose socket never came, after 30 s", async () => {
      const tab = await start();
      await bed.schedule.advanceBy(SHARED_TAB_RECONNECT_MS);
      expect(bed.tabs.find(tab.id)).toBeUndefined();
      expect(ended()[0]?.why).toBe("tab-closed");
    });

    it("keeps the share when a socket comes back inside the window", async () => {
      const tab = await start();
      const link = new FakeLink();
      bed.tabs.attach(tab.id, link, ANN);
      link.close();
      await bed.schedule.advanceBy(SHARED_TAB_RECONNECT_MS - 1_000);
      const again = new FakeLink();
      bed.tabs.attach(tab.id, again, ANN);
      await bed.schedule.advanceBy(SHARED_TAB_RECONNECT_MS * 2);
      expect(bed.tabs.find(tab.id)?.state).toBe("open");
      expect(bed.tabs.linkOf(tab.id)).toBe(again);
      expect(ended()).toEqual([]);
    });

    it("fails the request in flight when the socket closes", async () => {
      const tab = await start();
      const link = new FakeLink();
      bed.tabs.attach(tab.id, link, ANN);
      const asked = bed.pending.ask(tab.id, () => undefined, 10_000);
      const outcome = failureOf(asked);
      link.close();
      expect(await outcome).toContain("The tab closed before it answered");
    });

    it("ignores the close of a socket that was taken over", async () => {
      const tab = await start();
      const older = new FakeLink();
      const newer = new FakeLink();
      bed.tabs.attach(tab.id, older, ANN);
      bed.tabs.attach(tab.id, newer, ANN);
      older.close();
      expect(bed.tabs.linkOf(tab.id)).toBe(newer);
      expect(bed.tabs.find(tab.id)?.state).toBe("open");
    });
  });

  describe("stop", () => {
    it("ends the user's own share, closing its socket and saying why", async () => {
      const tab = await start();
      const link = new FakeLink();
      bed.tabs.attach(tab.id, link, ANN);
      await bed.tabs.stop(tab.id, ANN);
      expect(bed.tabs.find(tab.id)).toBeUndefined();
      expect(link.endedWith).toEqual(["Sharing stopped."]);
      expect(ended()[0]).toMatchObject({ why: "stopped", sharedTabId: tab.id });
    });

    it("fails the request in flight", async () => {
      const tab = await start();
      bed.tabs.attach(tab.id, new FakeLink(), ANN);
      const asked = bed.pending.ask(tab.id, () => undefined, 10_000);
      const outcome = failureOf(asked);
      await bed.tabs.stop(tab.id, ANN);
      expect(await outcome).toContain("The tab closed");
    });

    it("refuses another user's share, and one that doesn't exist", async () => {
      const tab = await start();
      await expect(bed.tabs.stop(tab.id, BEN)).rejects.toThrow(SharedTabNotFound);
      await expect(bed.tabs.stop("nope", ANN)).rejects.toThrow(SharedTabNotFound);
      expect(bed.tabs.find(tab.id)).toBeDefined();
    });
  });

  describe("sign-out", () => {
    it("ends the shares of a signed-out device and closes their sockets, leaving others", async () => {
      const mine = await start();
      const theirs = await bed.tabs.start(BEN, { threadId: OTHER_THREAD_ID, access: "read" });
      const mineLink = new FakeLink();
      const theirLink = new FakeLink();
      bed.tabs.attach(mine.id, mineLink, ANN);
      bed.tabs.attach(theirs.id, theirLink, BEN);

      bed.signedIn.signOut([ANN.signedInDeviceId]);

      expect(bed.tabs.find(mine.id)).toBeUndefined();
      expect(mineLink.endedWith).toEqual(["The shared tab was signed out."]);
      expect(ended().map((event) => event.why)).toEqual(["signed-out"]);
      expect(bed.tabs.find(theirs.id)).toBeDefined();
      expect(theirLink.endedWith).toEqual([]);
    });
  });

  it("ends every share as the service stops, telling its tab and its Thread", async () => {
    const tab = await start();
    const link = new FakeLink();
    bed.tabs.attach(tab.id, link, ANN);
    const asked = failureOf(bed.pending.ask(tab.id, () => undefined, 10_000));

    await bed.tabs.beforeApplicationShutdown();

    expect(bed.tabs.find(tab.id)).toBeUndefined();
    expect(await asked).toContain("The tab closed");
    expect(link.endedWith).toEqual(["The Office stopped, which ended the tab's share."]);
    expect(ended()[0]).toMatchObject({ why: "service-stopped", sharedTabId: tab.id });
  });

  it("lists the shares of a Thread, newest first", async () => {
    bed.schedule.setTime(new Date("2026-01-01T00:00:00Z"));
    const first = await start();
    bed.schedule.setTime(new Date("2026-01-01T00:01:00Z"));
    const second = await start();
    expect(bed.tabs.sharesOf(THREAD_ID).map((tab) => tab.id)).toEqual([second.id, first.id]);
    expect(bed.tabs.sharesOf(OTHER_THREAD_ID)).toEqual([]);
  });

  describe("the script allowance", () => {
    it("allows the sharing device while an operate share is open, and no other device", async () => {
      const tab = await operatingShare(bed);
      bed.tabs.attach(tab.id, new FakeLink(), ANN);
      expect(bed.tabs.anyDeviceAllowed()).toBe(true);
      expect(bed.tabs.allowsEvalOn(ANN.signedInDeviceId)).toBe(true);
      expect(bed.tabs.allowsEvalOn(BEN.signedInDeviceId)).toBe(false);
    });

    it("keeps allowing it through the reconnect window, then stops", async () => {
      const tab = await operatingShare(bed);
      const link = new FakeLink();
      bed.tabs.attach(tab.id, link, ANN);
      link.close();
      expect(bed.tabs.allowsEvalOn(ANN.signedInDeviceId)).toBe(true);
      await bed.schedule.advanceBy(SHARED_TAB_RECONNECT_MS);
      expect(bed.tabs.allowsEvalOn(ANN.signedInDeviceId)).toBe(false);
      expect(bed.tabs.anyDeviceAllowed()).toBe(false);
    });

    it("stops as soon as the user stops the share", async () => {
      const tab = await operatingShare(bed);
      await bed.tabs.stop(tab.id, ANN);
      expect(bed.tabs.allowsEvalOn(ANN.signedInDeviceId)).toBe(false);
    });

    it("is never allowed by a share that only reads", async () => {
      await start();
      expect(bed.tabs.anyDeviceAllowed()).toBe(false);
      expect(bed.tabs.allowsEvalOn(ANN.signedInDeviceId)).toBe(false);
    });
  });
});
