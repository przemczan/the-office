import { describe, expect, it } from "vitest";
import { durationWords, timeMarkWords } from "./time.ts";

describe("durationWords", () => {
  it("rounds to minutes, and hours past an hour", () => {
    expect([20_000, 120_000, 4_200_000, 7_200_000].map(durationWords)).toEqual([
      "<1 min",
      "2 min",
      "1h 10 min",
      "2h",
    ]);
  });
});

describe("timeMarkWords", () => {
  const reset = "2026-11-17T16:10:00.000Z";
  const sameDay = new Date("2026-11-17T08:00:00.000Z");
  const dayBefore = new Date("2026-11-16T12:00:00.000Z");

  it("words the short form as a clock time on the reader's day, with the day on another", () => {
    const text = `5-hour window cap (80%) · resets {time:${reset}}`;
    expect(timeMarkWords(text, sameDay, "Europe/Warsaw")).toBe(
      "5-hour window cap (80%) · resets 17:10",
    );
    expect(timeMarkWords(text, dayBefore, "Europe/Warsaw")).toBe(
      "5-hour window cap (80%) · resets Tue 17 Nov 17:10",
    );
  });

  it("words the sentence form as 'at' on the reader's day and 'on … at' on another", () => {
    const text = `It resets {at:${reset}}.`;
    expect(timeMarkWords(text, sameDay, "Europe/Warsaw")).toBe("It resets at 17:10.");
    expect(timeMarkWords(text, dayBefore, "Europe/Warsaw")).toBe(
      "It resets on Tue 17 Nov at 17:10.",
    );
  });

  it("words each mark in the zone it is given, the day as the reader has it", () => {
    expect(timeMarkWords(`{at:${reset}}`, sameDay, "Asia/Tokyo")).toBe("on Wed 18 Nov at 01:10");
  });

  it("shows a text with no mark as stored", () => {
    expect(timeMarkWords("Resets at midnight, {time} stays.", sameDay, "UTC")).toBe(
      "Resets at midnight, {time} stays.",
    );
  });
});
