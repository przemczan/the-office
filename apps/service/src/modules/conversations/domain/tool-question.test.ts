import { describe, expect, it } from "vitest";
import type { Message, MessageDraft } from "./message.js";
import { aThread } from "./thread.fixtures.js";
import {
  endToolQuestion,
  QUESTION_STOPPED_BY_THE_FIRE_ALARM,
  questionEnding,
} from "./tool-question.js";

const AT = new Date("2026-12-27T07:00:00Z");

function log(...drafts: readonly MessageDraft[]): Message[] {
  return drafts.map((draft, index) => ({
    ...draft,
    id: String(index),
    threadId: "thread",
    at: AT,
  }));
}

describe("how a tool's question ends", () => {
  const reply = { kind: "person", roleKey: "cto", text: "Half of it." } as const;

  it.each([
    [
      "the person's last message",
      [reply],
      { outcome: "answered", answer: { id: "0", text: "Half of it." } },
    ],
    [
      "a user's Stop",
      [reply, { kind: "held", heldBy: "stop", text: "Ana stopped Andy." }],
      { outcome: "stopped" },
    ],
    [
      "the fire alarm",
      [reply, { kind: "failure", reason: QUESTION_STOPPED_BY_THE_FIRE_ALARM }],
      { outcome: "stopped" },
    ],
    ["a failure", [reply, { kind: "failure", reason: "No engine." }], { outcome: "failed" }],
    ["no words at all", [], { outcome: "failed" }],
  ] as const)("ends by %s", (_what, drafts, ending) => {
    expect(questionEnding(log(...drafts))).toEqual(ending);
  });

  it("keeps which message the tool got, once and for good", () => {
    const startedByTool = { toolId: "t", name: "Morning report", version: 3, questionId: "q" };
    const asking = { ...aThread(), startedByTool };
    const answered = endToolQuestion(asking, questionEnding(log(reply)), AT);
    expect(answered?.thread.startedByTool).toEqual({
      ...startedByTool,
      ended: "answered",
      answerMessageId: "0",
    });
    expect(answered?.event).toMatchObject({ outcome: "answered", answer: "Half of it." });
    expect(answered && endToolQuestion(answered.thread, { outcome: "failed" }, AT)).toBeUndefined();

    const failed = endToolQuestion(asking, { outcome: "failed" }, AT);
    expect(failed?.thread.startedByTool).toEqual({ ...startedByTool, ended: "failed" });
  });
});
