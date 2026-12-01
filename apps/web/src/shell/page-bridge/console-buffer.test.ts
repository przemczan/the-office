import { CONSOLE_BUFFER_ENTRIES } from "@the-office/contracts";
import { describe, expect, it, vi } from "vitest";
import {
  CONSOLE_MESSAGE_CHARACTERS,
  ConsoleBuffer,
  installConsoleBuffer,
  stringifiedValue,
} from "./console-buffer.ts";

describe("the console buffer", () => {
  it("keeps the newest entries only", () => {
    const buffer = new ConsoleBuffer();
    for (let each = 0; each < CONSOLE_BUFFER_ENTRIES + 5; each += 1) buffer.record("log", [each]);
    const all = buffer.read({ limit: 200 });
    expect(all.items).toHaveLength(CONSOLE_BUFFER_ENTRIES);
    expect(all.items[0]?.message).toBe(String(CONSOLE_BUFFER_ENTRIES + 4));
    expect(all.items.at(-1)?.message).toBe("5");
  });

  it("stringifies and caps each entry as it is logged, never keeping the arguments", () => {
    const buffer = new ConsoleBuffer();
    const huge = { text: "x".repeat(10_000) };
    const circular: Record<string, unknown> = { name: "loop" };
    circular["self"] = circular;
    buffer.record("warn", ["hello", huge, circular, new Error("boom")]);
    const [entry] = buffer.read({}).items;
    expect(entry?.message.length).toBeLessThanOrEqual(CONSOLE_MESSAGE_CHARACTERS);
    expect(entry?.message.startsWith("hello ")).toBe(true);
    expect(Object.keys(entry ?? {}).toSorted()).toEqual(["at", "level", "message", "sequence"]);
    // Changing the object later changes nothing of what was kept.
    huge.text = "changed";
    expect(buffer.read({}).items[0]?.message).not.toContain("changed");
  });

  it("pages older entries by sequence and filters by level", () => {
    const buffer = new ConsoleBuffer();
    buffer.record("log", ["a"]);
    buffer.record("error", ["b"]);
    buffer.record("unhandled-rejection", ["c"]);
    buffer.record("log", ["d"]);
    const first = buffer.read({ limit: 2 });
    expect(first.items.map(({ message }) => message)).toEqual(["d", "c"]);
    expect(first.remaining).toBe(2);
    const next = buffer.read({ limit: 2, before: first.nextBefore ?? 0 });
    expect(next.items.map(({ message }) => message)).toEqual(["b", "a"]);
    expect(next.nextBefore).toBeNull();
    expect(buffer.read({ level: "error" }).items.map(({ message }) => message)).toEqual(["c", "b"]);
  });

  it("stringifies values that can't be written as JSON", () => {
    expect(stringifiedValue(undefined)).toBe("undefined");
    expect(stringifiedValue(10n)).toBe("10");
    expect(
      stringifiedValue({
        toJSON: () => {
          throw new Error("no");
        },
      }),
    ).toBe("[not readable]");
  });

  it("still calls the original console methods and records window errors", () => {
    const original = vi.fn<(...args: unknown[]) => void>();
    const target = {
      log: original,
      info: vi.fn<() => void>(),
      warn: vi.fn<() => void>(),
      error: vi.fn<() => void>(),
      debug: vi.fn<() => void>(),
    };
    const listeners = new Map<string, (event: unknown) => void>();
    const buffer = new ConsoleBuffer();
    installConsoleBuffer(
      target as unknown as Console,
      {
        addEventListener: (type: string, listener: unknown) =>
          listeners.set(type, listener as never),
      },
      buffer,
    );
    target.log("seen", 1);
    expect(original).toHaveBeenCalledWith("seen", 1);
    listeners.get("unhandledrejection")?.({ reason: "nope" });
    listeners.get("error")?.({ message: "bad", filename: "app.js", lineno: 3 });
    expect(buffer.read({}).items.map(({ level }) => level)).toEqual([
      "uncaught-error",
      "unhandled-rejection",
      "log",
    ]);
  });
});
