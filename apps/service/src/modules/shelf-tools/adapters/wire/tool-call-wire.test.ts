import {
  SHELF_TOOL_ATTACHMENT_FILE_MAX_BYTES,
  SHELF_TOOL_ATTACHMENT_TEXT_LENGTH,
  SHELF_TOOL_MESSAGES_PAGE_SIZE,
} from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import {
  ATTACHMENT_FILE_BYTES,
  ATTACHMENT_TEXT_LENGTH,
  MESSAGES_A_PAGE,
} from "../../domain/thread-and-attachment-read.js";
import { checkedCall, onTheWire } from "./tool-call-wire.js";

const ID = "10000000-0000-4000-8000-000000000001";

describe("the reads of Threads and Attachments on the wire", () => {
  it("keep the contract's limits", () => {
    expect([MESSAGES_A_PAGE, ATTACHMENT_TEXT_LENGTH, ATTACHMENT_FILE_BYTES]).toEqual([
      SHELF_TOOL_MESSAGES_PAGE_SIZE,
      SHELF_TOOL_ATTACHMENT_TEXT_LENGTH,
      SHELF_TOOL_ATTACHMENT_FILE_MAX_BYTES,
    ]);
  });

  it("go on where the page before ended", () => {
    const text = { call: "attachments.text", id: ID } as const;
    expect(checkedCall(text)).toEqual({ ...text, from: 0 });
    const next = onTheWire({ ...text, from: 0 }, { text: "Hi", next: 200_000 });
    expect(next).toEqual({ text: "Hi", next: "200000" });
    expect(checkedCall({ ...text, after: "200000" })).toEqual({ ...text, from: 200_000 });

    const messages = { call: "threads.messages", thread: ID, after: ID } as const;
    expect(checkedCall(messages)).toEqual(messages);
  });

  it.each([
    { call: "threads.messages", thread: ID, after: "2" },
    { call: "attachments.text", id: ID, after: "-1" },
    { call: "attachments.text", id: ID, after: "1e9" },
    { call: "threads.list", of: { kind: "chat", id: ID } },
    { call: "threads.list", of: { kind: "idea", id: ID } },
  ])("refuse %j as a wrong call", (call) => {
    expect(() => checkedCall(call)).toThrow(expect.objectContaining({ code: "wrong-call" }));
  });

  it("send a file's bytes in base64, and null for none", () => {
    const asked = { call: "attachments.file", id: ID } as const;
    expect(onTheWire(asked, { file: { bytes: Buffer.from("Hi"), size: 2 } })).toEqual({
      file: { bytes: "SGk=", size: 2 },
    });
    expect(onTheWire(asked, { file: null })).toEqual({ file: null });
  });
});
