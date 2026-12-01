import type { Task } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import {
  landingBeforeHovered,
  landsAfter,
  placementAmong,
  placementByStep,
} from "./board-placement.ts";

const card = (id: string): Task => ({ id }) as Task;
const [first, second, third] = [card("first"), card("second"), card("third")];
const cards = [first, second, third];

describe("placementAmong", () => {
  it("puts a card dropped on the first at the top of what shows", () => {
    expect(placementAmong(cards, third, "first")).toEqual({ above: null, below: "first" });
  });

  it("puts a card dropped on another between it and the card above it", () => {
    expect(placementAmong(cards, first, "third")).toEqual({ above: "second", below: "third" });
  });

  it("puts a card dropped past the last at the end", () => {
    expect(placementAmong(cards, first, undefined)).toEqual({ above: "third", below: null });
  });

  it("leaves a card dropped back onto its place", () => {
    expect(placementAmong(cards, second, "third")).toBeUndefined();
    expect(placementAmong(cards, third, undefined)).toBeUndefined();
  });

  it("leaves a card dropped on itself", () => {
    expect(placementAmong(cards, second, "second")).toBeUndefined();
  });

  it("leaves a card dropped on one that has since gone", () => {
    expect(placementAmong(cards, third, "gone")).toBeUndefined();
  });
});

describe("placementByStep", () => {
  it("moves a card above the one before it", () => {
    expect(placementByStep(cards, second, "up")).toEqual({ above: null, below: "first" });
    expect(placementByStep(cards, third, "up")).toEqual({ above: "first", below: "second" });
  });

  it("moves a card below the one after it", () => {
    expect(placementByStep(cards, first, "down")).toEqual({ above: "second", below: "third" });
    expect(placementByStep(cards, second, "down")).toEqual({ above: "third", below: null });
  });

  it("leaves the first card going up and the last going down", () => {
    expect(placementByStep(cards, first, "up")).toBeUndefined();
    expect(placementByStep(cards, third, "down")).toBeUndefined();
  });

  it("leaves a card that isn't among them", () => {
    expect(placementByStep(cards, card("gone"), "up")).toBeUndefined();
  });
});

describe("a card dragged onto another", () => {
  it("lands before it when dragged up", () => {
    expect(landsAfter(cards, third, "first")).toBe(false);
    expect(landingBeforeHovered(cards, third, "first")).toBe("first");
  });

  it("lands after it when dragged down, so the card below can be passed", () => {
    expect(landsAfter(cards, first, "second")).toBe(true);
    expect(landingBeforeHovered(cards, first, "second")).toBe("third");
    expect(placementAmong(cards, first, landingBeforeHovered(cards, first, "second"))).toEqual({
      above: "second",
      below: "third",
    });
  });

  it("lands at the end when dragged onto the last", () => {
    expect(landingBeforeHovered(cards, first, "third")).toBeUndefined();
    expect(placementAmong(cards, first, undefined)).toEqual({ above: "third", below: null });
  });
});

describe("Move to top", () => {
  it("puts a card before the first, and leaves the first where it is", () => {
    expect(placementAmong(cards, third, first.id)).toEqual({ above: null, below: "first" });
    expect(placementAmong(cards, second, first.id)).toEqual({ above: null, below: "first" });
    expect(placementAmong(cards, first, first.id)).toBeUndefined();
  });
});
