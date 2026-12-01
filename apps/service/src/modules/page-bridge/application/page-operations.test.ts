import { beforeEach, describe, expect, it } from "vitest";
import type { PageRequest } from "../ports/page-bridge-link.js";
import { PAGE_CONTENT_NOTICE } from "../domain/page-content.js";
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

const CLICK: PageRequest = { kind: "click", params: { selector: "button.save" } };
const CLICKED = { clicked: { tag: "button", name: "Save" }, matched: 1 };

const flush = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

describe("PageOperations", () => {
  let bed: PageBridgeTestbed;
  let link: FakeLink;

  beforeEach(() => {
    bed = pageBridgeTestbed();
    link = new FakeLink();
  });

  const share = async (access: "read" | "read-and-write", by = ANN, threadId = THREAD_ID) => {
    const tab = await bed.tabs.start(by, { threadId, access });
    bed.tabs.attach(tab.id, link, by);
    return tab;
  };

  it("asks the tab shared with operate access and answers the wrapped result", async () => {
    await share("read-and-write");
    const operating = bed.operations.operate(SESSION_ID, CLICK);
    await flush();
    expect(link.requests[0]?.request).toEqual(CLICK);
    link.say({ type: "answer", requestId: link.requests[0]!.requestId, result: CLICKED });
    const text = await operating;
    expect(text.startsWith(PAGE_CONTENT_NOTICE)).toBe(true);
    expect(text).toContain('"matched":1');
  });

  it("refuses a person whose Authority doesn't allow Operate the page", async () => {
    await share("read-and-write");
    bed.operateAuthority.allowed = false;
    expect(await failureOf(bed.operations.operate(SESSION_ID, CLICK))).toContain(
      "doesn't allow Operate the page",
    );
    expect(link.requests).toEqual([]);
  });

  it("refuses a tab shared for reading only", async () => {
    await share("read");
    expect(await failureOf(bed.operations.operate(SESSION_ID, CLICK))).toContain(
      "shared for reading only",
    );
    expect(link.requests).toEqual([]);
  });

  it("refuses when the tab is shared with another Thread", async () => {
    await share("read-and-write", ANN, OTHER_THREAD_ID);
    expect(await failureOf(bed.operations.operate(SESSION_ID, CLICK))).toContain(
      "No tab is shared with this Thread",
    );
    expect(link.requests).toEqual([]);
  });

  it("refuses a tab named from another Thread", async () => {
    const other = await share("read-and-write", ANN, OTHER_THREAD_ID);
    expect(await failureOf(bed.operations.operate(SESSION_ID, CLICK, other.id))).toContain(
      "another Thread",
    );
  });

  it("refuses a tab shared by a user other than the Thread's", async () => {
    await share("read-and-write", BEN);
    expect(await failureOf(bed.operations.operate(SESSION_ID, CLICK))).toContain(
      "a user other than the one you are working for",
    );
    expect(link.requests).toEqual([]);
  });
});
