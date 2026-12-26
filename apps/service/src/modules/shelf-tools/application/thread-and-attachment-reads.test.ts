import { beforeEach, describe, expect, it } from "vitest";
import type { ThreadOrAttachmentRead } from "../domain/thread-and-attachment-read.js";
import {
  ATTACHMENTS,
  inProjects,
  MESSAGES,
  officeRecords,
  RecordedAttachments,
  RecordedThreads,
  RECORDS,
  THREADS,
} from "../shelf-tools.fixtures.js";
import { ThreadAndAttachmentReads } from "./thread-and-attachment-reads.js";

const SHOWN = inProjects("shown");
const BOTH = inProjects("shown", "outside");
const EVERY = { projects: null, officeWide: false };
const UNKNOWN = "10000000-0000-4000-8000-00000000ffff";

let attachments: RecordedAttachments;
let reads: ThreadAndAttachmentReads;

beforeEach(() => {
  attachments = new RecordedAttachments();
  reads = new ThreadAndAttachmentReads(officeRecords().work, new RecordedThreads(), attachments);
});

const threadsOf = (kind: "task" | "initiative", id: string) =>
  ({ call: "threads.list", of: { kind, id } }) as const;
const attachmentsOf = (kind: "task" | "idea" | "initiative", id: string) =>
  ({ call: "attachments.list", of: { kind, id } }) as const;
const messagesOf = (thread: string, after?: string) =>
  ({ call: "threads.messages", thread, after }) as const;
const textOf = (id: string, from = 0) => ({ call: "attachments.text", id, from }) as const;
const zipFilesOf = (id: string) => ({ call: "attachments.zip-files", id }) as const;
const fileOf = (id: string) => ({ call: "attachments.file", id }) as const;

const NO_MESSAGES = { messages: null, next: null };
const NO_TEXT = { text: null, next: null };

describe("what a tool reads of Threads", () => {
  it("lists a picked Project's, by the contract's fields alone", async () => {
    const answer = await reads.answer(threadsOf("task", RECORDS.shownTask), SHOWN);
    expect(answer).toEqual({
      threads: [
        {
          id: THREADS.shown,
          kind: "stage",
          title: "Implement",
          person: "Jim",
          startedAt: expect.any(Date) as Date,
        },
      ],
    });
  });

  it("answers the messages a page at a time, by the contract's fields alone", async () => {
    const message = {
      at: expect.any(Date) as Date,
      writtenBy: "Jim, the Developer",
      text: "Done.",
    };
    const first = await reads.answer(messagesOf(THREADS.shown), SHOWN);
    expect(first).toEqual({
      messages: [
        { ...message, id: MESSAGES[0] },
        { ...message, id: MESSAGES[1] },
      ],
      next: MESSAGES[1],
    });
    expect(await reads.answer(messagesOf(THREADS.shown, MESSAGES[1]), SHOWN)).toEqual({
      messages: [{ ...message, id: MESSAGES[2] }],
      next: null,
    });
  });

  it.each([RECORDS.outsideTask, UNKNOWN])("answers the same null for Task %s", async (id) => {
    expect(await reads.answer(threadsOf("task", id), SHOWN)).toEqual({ threads: null });
  });

  it.each([THREADS.outside, UNKNOWN])("answers the same null for Thread %s", async (id) => {
    expect(await reads.answer(messagesOf(id), SHOWN)).toEqual(NO_MESSAGES);
  });
});

describe("what a tool reads of an Initiative", () => {
  const asked: readonly ThreadOrAttachmentRead[] = [
    threadsOf("initiative", RECORDS.bothInitiative),
    messagesOf(THREADS.onBoth),
    attachmentsOf("initiative", RECORDS.bothInitiative),
    textOf(ATTACHMENTS.onBoth),
  ];

  it.each(asked)("$call needs every Project its Tasks are in", async (read) => {
    const [key = ""] = Object.keys(await reads.answer(read, BOTH));
    expect(await reads.answer(read, SHOWN)).toMatchObject({ [key]: null });
    expect(await reads.answer(read, BOTH)).not.toMatchObject({ [key]: null });
    expect(await reads.answer(read, EVERY)).not.toMatchObject({ [key]: null });
  });

  it("is nothing while it has no Task", async () => {
    const read = threadsOf("initiative", RECORDS.emptyInitiative);
    expect(await reads.answer(read, EVERY)).toEqual({ threads: null });
  });
});

describe("what a tool reads of Attachments", () => {
  it("lists a Task's and an Idea's, a Files space link by its name alone", async () => {
    const answer = await reads.answer(attachmentsOf("task", RECORDS.shownTask), SHOWN);
    const none = { mediaType: null, size: null, address: null, name: "notes.md" };
    const addedAt = expect.any(Date) as Date;
    expect(answer).toMatchObject({ attachments: { length: 4 } });
    expect(answer).toEqual({
      attachments: expect.arrayContaining([
        { ...none, id: ATTACHMENTS.filesSpaceLink, kind: "files-space-link", addedAt },
      ]) as unknown,
    });
    expect(await reads.answer(attachmentsOf("idea", RECORDS.shownIdea), SHOWN)).toMatchObject({
      attachments: [{ id: ATTACHMENTS.shownIdeas }],
    });
  });

  it("reads a file's text in parts, a zip's files and the bytes", async () => {
    expect(await reads.answer(textOf(ATTACHMENTS.shown), SHOWN)).toEqual({
      text: "it from 0",
      next: 9,
    });
    expect(
      await reads.answer({ ...textOf(ATTACHMENTS.shown, 9), zipFile: "a.txt" }, SHOWN),
    ).toEqual({ text: "a.txt from 9", next: null });
    expect(await reads.answer(zipFilesOf(ATTACHMENTS.shown), SHOWN)).toEqual({
      files: [{ path: "a.txt", size: 3 }],
    });
    expect(await reads.answer(fileOf(ATTACHMENTS.shown), SHOWN)).toEqual({
      file: { bytes: Buffer.from("# Radar"), size: 7 },
    });
  });

  it.each([
    ["outside the Projects picked", ATTACHMENTS.outside],
    ["of an Office-wide Idea", ATTACHMENTS.officeWide],
    ["that is a link", ATTACHMENTS.link],
    ["that is a Files space link", ATTACHMENTS.filesSpaceLink],
    ["The Office doesn't know", UNKNOWN],
  ])("opens none %s", async (_, id) => {
    const picked = id === ATTACHMENTS.officeWide ? EVERY : SHOWN;
    expect(await reads.answer(textOf(id), picked)).toEqual(NO_TEXT);
    expect(await reads.answer(zipFilesOf(id), picked)).toEqual({ files: null });
    expect(await reads.answer(fileOf(id), picked)).toEqual({ file: null });
    expect(attachments.opened).toEqual([]);
  });

  it("lists none of an Idea in no Project", async () => {
    const read = attachmentsOf("idea", RECORDS.officeWideIdea);
    expect(await reads.answer(read, EVERY)).toEqual({ attachments: null });
  });

  it("refuses a file over the limit before it reads it", async () => {
    await expect(reads.answer(fileOf(ATTACHMENTS.large), SHOWN)).rejects.toMatchObject({
      code: "limit",
      message: "A tool reads an Attachment's file of at most 10 MB.",
    });
    expect(attachments.opened).toEqual([]);
  });
});
