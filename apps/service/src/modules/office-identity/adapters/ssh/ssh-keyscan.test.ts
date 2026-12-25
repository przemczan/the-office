import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recordingExternalCalls } from "../../../../platform/external-calls/external-calls.fixtures.js";
import { GITHUB_ED25519 } from "../../domain/github-host-key.js";
import { SshKeyscan } from "./ssh-keyscan.js";

describe("SshKeyscan", () => {
  let folder: string;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "office-keyscan-"));
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(folder, { recursive: true, force: true });
  });

  /** Scans with `body` run in ssh-keyscan's place, or with no such program when left out. */
  async function scanned(body?: string) {
    if (body !== undefined) {
      await writeFile(join(folder, "ssh-keyscan"), `#!/bin/bash\n${body}\n`);
      await chmod(join(folder, "ssh-keyscan"), 0o755);
    }
    vi.stubEnv("PATH", folder);
    const { externalCalls, recorded, spans } = recordingExternalCalls();
    const keys = await new SshKeyscan(externalCalls)
      .scan("git.example.com", 22)
      .catch((error: unknown) => error);
    return { keys, recorded, reason: spans()[0]?.attributes["office.external_call.reason"] };
  }

  it("records a host that gave its keys as answered, and one that gave none as unreachable", async () => {
    const given = await scanned(`echo "git.example.com ${GITHUB_ED25519}"`);
    expect(given.keys).toHaveLength(1);
    expect(given.recorded).toMatchObject([
      { call: { service: "ssh", operation: "read host keys" }, failed: false },
    ]);

    const none = await scanned("exit 1");
    expect(none.keys).toEqual([]);
    expect(none.reason).toBe("unreachable");
  });

  it("records a program that couldn't start, its error unchanged", async () => {
    const { keys, reason } = await scanned();

    expect(keys).toMatchObject({ message: expect.stringMatching(/^ssh-keyscan could not run/) });
    expect(reason).toBe("couldn't start");
  });
});
