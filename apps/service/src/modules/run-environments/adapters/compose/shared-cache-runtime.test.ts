import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { REAL_RUNTIME_TEST, realRuntimeMissing } from "./compose-command-line.fixtures.js";
import {
  ComposeCommandLine,
  volumeCopyArguments,
  volumeSizeArguments,
} from "./compose-command-line.js";

const run = promisify(execFile);
const IMAGE = "busybox:1.37.0";
const missing = await realRuntimeMissing();

describe("the command lines that copy and measure a volume", () => {
  it("mount the source read-only and reach no network", () => {
    const line = volumeCopyArguments({ from: "cache", to: "task_gradle", image: IMAGE });
    expect(line).toContain("type=volume,source=cache,target=/office-volume-from,readonly");
    expect(line).toContain("type=volume,source=task_gradle,target=/office-volume-to");
    expect(line.join(" ")).toContain("--name task_gradle-copy --network none");
    expect(volumeSizeArguments("cache", IMAGE)).toContain(
      "type=volume,source=cache,target=/office-volume-from,readonly",
    );
  });
});

/** What the script prints, run as root in the image with the volume at /volume. */
async function inVolume(volume: string, script: string): Promise<string> {
  const mount = `type=volume,source=${volume},target=/volume`;
  const line = ["run", "--rm", "--mount", mount, IMAGE, "sh", "-c", script];
  return (await run("docker", line)).stdout;
}

describe.skipIf(missing !== undefined)("a volume copied by the real runtime", () => {
  const runtime = new ComposeCommandLine();
  const from = `office-test-${randomUUID()}`;
  const to = `office-test-${randomUUID()}`;

  beforeAll(async () => {
    await runtime.createVolume(from, {});
    await runtime.createVolume(to, {});
  }, REAL_RUNTIME_TEST.timeout);

  afterAll(async () => {
    await runtime.removeVolumes([from, to]);
  }, REAL_RUNTIME_TEST.timeout);

  it(
    "holds the same files with their owners and modes, and is gone once removed",
    REAL_RUNTIME_TEST,
    async () => {
      const listed = "cd /volume && find . | sort | xargs stat -c '%n %u:%g %a' && cat .hidden/jar";
      await inVolume(
        from,
        "cd /volume && mkdir .hidden && echo cached > .hidden/jar && chmod 640 .hidden/jar && ln -s .hidden link && chown -R 1000:1000 . && chmod 750 .",
      );

      await runtime.copyVolume({ from, to, image: IMAGE });

      expect(await inVolume(to, listed)).toBe(await inVolume(from, listed));
      expect(await runtime.volumeSizeBytes(to, IMAGE)).toBeGreaterThan(0);
      expect(await runtime.volumeExists(to)).toBe(true);
      await runtime.removeVolumes([to]);
      expect(await runtime.volumeExists(to)).toBe(false);
    },
  );
});
