import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { textPartOf } from "./text-part.js";

/** The text a byte at a time, so its characters are cut between chunks. */
const inBytes = (text: string) =>
  Readable.from([...Buffer.from(text)].map((byte) => Buffer.from([byte])));

describe("textPartOf", () => {
  it("reads a text in parts that join to the whole, never splitting a character", async () => {
    const whole = "Zażółć 🎉🎉 gęślą\r\njaźń";
    const parts: string[] = [];
    for (let from: number | null = 0; from !== null;) {
      const { text, next } = await textPartOf(inBytes(whole), from, 8);
      parts.push(text);
      from = next;
    }
    expect(parts.join("")).toBe(whole);
    expect(parts.length).toBeGreaterThan(2);
    for (const part of parts) expect(part).not.toMatch(/\p{Surrogate}/u);
  });

  it("answers an empty last part past the end", async () => {
    await expect(textPartOf(Readable.from(["abc"]), 9, 8)).resolves.toEqual({
      text: "",
      next: null,
    });
    await expect(textPartOf(Readable.from(["abc"]), 0, 3)).resolves.toEqual({
      text: "abc",
      next: null,
    });
  });
});
