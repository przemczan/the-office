import type { QueuedTask, TaskSummary } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { queueAfterMove, queueTargetAt, queueTargetByStep } from "./board-queue.ts";

const card = (id: string, ...blockedBy: string[]): TaskSummary =>
  ({ id, blockedBy }) as TaskSummary;
const cardsOf = (ids: string): TaskSummary[] => [...ids].map((id) => card(id));
const entry = (taskId: string, place: number): QueuedTask => ({ taskId, place }) as QueuedTask;
const queueOf = (ids: string): QueuedTask[] => [...ids].map((id, at) => entry(id, at + 1));
const order = (queue: readonly QueuedTask[]): string => queue.map(({ taskId }) => taskId).join("");

describe("queueTargetAt", () => {
  const cards = cardsOf("abcde");
  const dropped = (moving: string, over?: string, below?: string) =>
    queueTargetAt(cards, cardsOf(moving), { over, below });

  it("lands after a card dragged down onto, and before one dragged up onto", () => {
    expect(dropped("b", "d")).toEqual({ after: "d" });
    expect(dropped("d", "b")).toEqual({ before: "b" });
    expect(dropped("b", "c")).toEqual({ after: "c" });
  });

  it("lands between two cards or blocks, or at the column's end", () => {
    expect(dropped("b", undefined, "e")).toEqual({ before: "e" });
    expect(dropped("b")).toEqual({ after: "e" });
  });

  it("moves a block's cards as one", () => {
    expect(dropped("bc", "d")).toEqual({ after: "d" });
    expect(dropped("cd", "a")).toEqual({ before: "a" });
  });

  it("is none where the cards would stay as they are", () => {
    expect(dropped("b", "b")).toBeUndefined();
    expect(dropped("bc", "c")).toBeUndefined();
    expect(dropped("bc", undefined, "b")).toBeUndefined();
    expect(dropped("bc", undefined, "d")).toBeUndefined();
    expect(dropped("e")).toBeUndefined();
    expect(dropped("abcde")).toBeUndefined();
  });
});

describe("queueTargetByStep", () => {
  // d waits for c, which waits for b; a and e are on their own.
  const cards = [card("a"), card("b"), card("c", "b"), card("d", "c"), card("e")];
  const step = (id: string, direction: "up" | "down", shown = cards) =>
    queueTargetByStep(shown, card(id), direction, { tasks: cards, queue: queueOf("abcde") });

  it("passes the nearest card", () => {
    expect(step("e", "up")).toEqual({ before: "d" });
    expect(step("a", "down")).toEqual({ after: "b" });
  });

  it("goes past its own blockers on the way up and what waits for it on the way down", () => {
    expect(step("d", "up")).toEqual({ before: "a" });
    expect(step("b", "down")).toEqual({ after: "e" });
  });

  it("counts a blocker the filters hide", () => {
    const shown = cards.filter(({ id }) => id !== "c");
    expect(step("d", "up", shown)).toEqual({ before: "a" });
  });

  it("has nowhere to go at an end, or with only tied Tasks that way", () => {
    expect(step("a", "up")).toBeUndefined();
    expect(step("e", "down")).toBeUndefined();
    expect(step("d", "up", cards.slice(1))).toBeUndefined();
    expect(step("b", "down", cards.slice(0, 4))).toBeUndefined();
  });
});

describe("queueAfterMove", () => {
  it("puts the Tasks next to the target in the queue's order, and gives every place again", () => {
    const moved = queueAfterMove(queueOf("abcde"), { taskIds: ["d", "b"], before: "a" });

    expect(order(moved)).toBe("bdace");
    expect(moved.map(({ place }) => place)).toEqual([1, 2, 3, 4, 5]);
    expect(order(queueAfterMove(queueOf("abc"), { taskIds: ["a"], after: "b" }))).toBe("bac");
  });

  it("leaves the queue alone when the target has left it", () => {
    expect(order(queueAfterMove(queueOf("abc"), { taskIds: ["a"], after: "z" }))).toBe("abc");
  });
});
