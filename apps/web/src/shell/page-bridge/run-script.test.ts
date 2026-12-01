import { afterEach, describe, expect, it, vi } from "vitest";
import { runScript } from "./run-script.ts";

afterEach(() => {
  vi.useRealTimers();
});

describe("run-script", () => {
  it("awaits an async script and answers its value as JSON", async () => {
    const result = await runScript({
      script: "await new Promise((resolve) => setTimeout(resolve, 1)); return { done: true };",
    });
    expect(result).toEqual({ value: '{"done":true}', cut: false });
  });

  it("answers the script's error in words", async () => {
    await expect(runScript({ script: "throw new Error('boom');" })).rejects.toThrow(
      "The script threw: boom",
    );
  });

  it("stops waiting once its time is up", async () => {
    vi.useFakeTimers();
    const running = runScript({ script: "await new Promise(() => {});", timeoutSeconds: 2 });
    // Handled at once, so its rejection isn't reported as unhandled while time advances.
    void running.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(2_000);
    await expect(running).rejects.toThrow("didn't finish within 2 s");
  });
});
