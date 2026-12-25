import { chmod, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { recordingExternalCalls } from "../../../../platform/external-calls/external-calls.fixtures.js";
import { ED25519_KEY, RSA_KEY } from "../../domain/server.fixtures.js";
import type { ConnectionOptions, GuardTarget } from "../../ports/server-connections.js";
import { askGuard, failureIn, GuardAnswer, sshArguments } from "./guard-connection.js";
import type { ServerKeyFiles } from "./server-key-files.js";

const TARGET: GuardTarget = {
  installedAppId: "app-1",
  projectId: "project-1",
  account: "office-shop-a1b2",
  keyOf: "operations",
  address: "nas.local",
  port: 2222,
  hostKey: ED25519_KEY,
};
const READ_LIMIT = 4 * 1024 * 1024;

describe("sshArguments", () => {
  const files = { folder: "/keys", privateKey: "/keys/key", knownHosts: "/keys/known_hosts" };

  it("offers that key alone, to that host key alone, by none of the user's settings", () => {
    const given = sshArguments(TARGET, files, "check");

    expect(given.slice(0, 2)).toEqual(["-F", "none"]);
    expect(given).toEqual(
      expect.arrayContaining([
        "BatchMode=yes",
        "IdentitiesOnly=yes",
        "IdentityAgent=none",
        "StrictHostKeyChecking=yes",
        "GlobalKnownHostsFile=/dev/null",
        'UserKnownHostsFile="/keys/known_hosts"',
        "HostKeyAlgorithms=ssh-ed25519",
        "ClearAllForwardings=yes",
      ]),
    );
    expect(given.slice(-5)).toEqual(["-l", TARGET.account, "--", "nas.local", "check"]);
  });

  it("takes an RSA host key by its SHA-2 signatures", () => {
    expect(sshArguments({ ...TARGET, hostKey: RSA_KEY }, files, "check")).toContain(
      "HostKeyAlgorithms=rsa-sha2-512,rsa-sha2-256,ssh-rsa",
    );
  });
});

describe("GuardAnswer", () => {
  it("reads the first line apart, however the bytes come", () => {
    const answer = new GuardAnswer();
    for (const byte of Buffer.from("first ż\nrest ż\nmore")) answer.take(Buffer.of(byte));

    expect(answer.exchange(false)).toEqual({
      kind: "answered",
      firstLine: "first ż",
      rest: "rest ż\nmore",
      cutBytes: 0,
      timedOut: false,
    });
  });

  it("keeps the newest part of a long output, and counts what it left out", () => {
    const answer = new GuardAnswer();
    answer.take(Buffer.from("first\n"));
    const parts = 5;
    for (let part = 0; part < parts; part += 1) answer.take(Buffer.alloc(1024 * 1024, `${part}`));
    answer.take(Buffer.from("end"));

    const exchange = answer.exchange(true);

    expect(exchange).toMatchObject({ timedOut: true, cutBytes: 1024 * 1024 + 3 });
    if (exchange.kind !== "answered") throw new Error("It answered.");
    expect(exchange.rest).toHaveLength(READ_LIMIT);
    expect(exchange.rest.endsWith("4end")).toBe(true);
  });
});

describe("failureIn", () => {
  it.each([
    ["Host key verification failed.", { kind: "host-key-changed" }],
    ["WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!", { kind: "host-key-changed" }],
    ["Unable to negotiate: no matching host key type found.", { kind: "host-key-changed" }],
    ["office-a@nas: Permission denied (publickey).", { kind: "not-let-in" }],
    [
      "ssh: connect to host nas.local port 2222: Connection refused",
      {
        kind: "unreachable",
        reason: "The connection on port 2222 failed. Test the connection to see why.",
      },
    ],
  ])("reads %j", (errors, failure) => {
    expect(failureIn(errors, 2222)).toEqual(failure);
  });
});

describe("askGuard", () => {
  let folder: string;
  let files: ServerKeyFiles;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "office-guard-connection-"));
    files = { folder, privateKey: join(folder, "key"), knownHosts: join(folder, "known_hosts") };
  });
  afterEach(() => rm(folder, { recursive: true, force: true }));

  /** A program in ssh's place that does `body`. */
  async function ask(body: string, timeLimitSeconds = 30, options?: ConnectionOptions) {
    const ssh = join(folder, "ssh");
    await writeFile(ssh, `#!/bin/bash\n${body}\n`);
    await chmod(ssh, 0o755);
    return askGuard(ssh, TARGET, files, "check", timeLimitSeconds, options);
  }

  /** How the call to the Server counts when `body` runs in ssh's place. */
  async function outcomeOf(body: string, timeLimitSeconds = 30, options?: ConnectionOptions) {
    const { externalCalls, spans } = recordingExternalCalls();
    const ssh = join(folder, "ssh");
    await writeFile(ssh, `#!/bin/bash\n${body}\n`);
    await chmod(ssh, 0o755);
    await askGuard(ssh, TARGET, files, "status a1", timeLimitSeconds, options, (run) =>
      externalCalls.run({ service: "ssh", operation: "read status" }, run),
    );
    const attributes = spans()[0]?.attributes;
    return (
      attributes?.["office.external_call.reason"] ?? attributes?.["office.external_call.outcome"]
    );
  }

  it("answers what the Server printed, its input open and its host key the one known", async () => {
    // read ends with a code over 128 when its time passed, and 1 at the end of the input.
    const exchange = await ask(
      'echo "the-office-guard 1 check"; read -t 0.2; echo "input $?"; echo "asked ${!#}"; exit 1',
    );

    expect(exchange).toMatchObject({
      kind: "answered",
      firstLine: "the-office-guard 1 check",
      rest: "input 142\nasked check\n",
      timedOut: false,
    });
    expect(await readFile(files.knownHosts, "utf8")).toBe(
      `app-1 ${ED25519_KEY.type} ${ED25519_KEY.key}\n`,
    );
    expect((await readdir(folder)).toSorted()).toEqual(["known_hosts", "ssh"]);
  });

  it("sends a line on the input alone, and leaves the input open after it", async () => {
    const exchange = await ask(
      'echo first; read -r line; echo "$line"; read -t 0.2; echo "input $?"; echo "asked $*"',
      30,
      { inputLine: "df -h # 'all'" },
    );

    expect(exchange).toMatchObject({ rest: expect.stringMatching(/^df -h # 'all'\ninput 142\n/) });
    expect(exchange).not.toMatchObject({ rest: expect.stringMatching(/asked .*df -h/) });
  });

  it("tells ssh's own failure from a Server that ended without a word", async () => {
    expect(await ask('echo "Permission denied (publickey)." >&2; exit 255')).toEqual({
      kind: "not-let-in",
    });
    expect(await ask("exit 127")).toMatchObject({ kind: "answered", firstLine: "", rest: "" });
  });

  it("ends the connection once the time limit has passed", async () => {
    // The limit counts from the connection, which has 10 seconds of its own.
    const exchange = await ask('echo "the-office-guard 1 started"; exec sleep 30', -9.7);

    expect(exchange).toMatchObject({
      kind: "answered",
      firstLine: "the-office-guard 1 started",
      timedOut: true,
    });
  });

  it("counts what the app's own command came to as an answer", async () => {
    const printed = 'echo "the-office-guard 1 started"; echo "down"';

    expect(await outcomeOf(`${printed}; echo "the-office-guard ended 3"; exit 3`)).toBe("answered");
    expect(await outcomeOf(`${printed}; echo "the-office-guard ended 255"; exit 255`)).toBe(
      "answered",
    );
  });

  it("counts ssh's own failure, a lost connection and a timeout as failed, an abort not", async () => {
    expect(await outcomeOf("exit 255")).toBe("unreachable");
    expect(await outcomeOf('echo "Permission denied (publickey)." >&2; exit 255')).toBe(
      "refused sign-in",
    );
    expect(await outcomeOf('echo "the-office-guard 1 started"; exit 255')).toBe("unreachable");
    expect(await outcomeOf("exec sleep 30", -9.7)).toBe("timed out");
    expect(await outcomeOf("exec sleep 30", 30, { signal: AbortSignal.abort() })).toBe("aborted");
  });

  it("says when there is no ssh", async () => {
    await expect(askGuard(join(folder, "none"), TARGET, files, "check", 30)).rejects.toThrow(
      "ssh could not run",
    );
  });
});
