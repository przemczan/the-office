import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  externalCallsForTests,
  recordingExternalCalls,
} from "../../../../platform/external-calls/external-calls.fixtures.js";
import { OfficeDataDirectory } from "../../../../platform/office-data/office-data-directory.js";
import { ED25519_KEY, RSA_KEY } from "../../domain/server.fixtures.js";
import type { GuardQuestion } from "../../ports/server-connections.js";
import { serverKeyFiles } from "./server-key-files.js";
import { hostKeysIn, SshServerConnections } from "./ssh-server-connections.js";

/** Asking for host keys reads no key of an Installed app. */
const OFFICE_DATA = new OfficeDataDirectory("/nowhere");
const LOCALHOST = "127.0.0.1";
let listening: Server | undefined;

afterEach(async () => {
  await new Promise((resolve) => (listening ? listening.close(resolve) : resolve(undefined)));
  listening = undefined;
});

/** The port of a stand-in that greets each connection so, then hangs up. */
async function portAnswering(greet: (socket: Socket) => void): Promise<number> {
  const server = createServer((socket) => {
    // Drained, or it never sees the other side end and the server never closes.
    socket.on("error", () => undefined).resume();
    greet(socket);
  });
  listening = server;
  await new Promise<void>((resolve) => server.listen(0, LOCALHOST, resolve));
  return (server.address() as AddressInfo).port;
}

describe("SshServerConnections", () => {
  it("says the name has no address", async () => {
    const answer = await new SshServerConnections(OFFICE_DATA, externalCallsForTests()).hostKeys({
      address: "nas.invalid",
      port: 22,
    });

    expect(answer).toEqual({
      kind: "unreachable",
      reason: expect.stringMatching(/^(nas\.invalid has no address|The address of nas\.invalid)/),
    });
  });

  it("says nothing answers on the port", async () => {
    const port = await portAnswering((socket) => socket.end());
    await new Promise((resolve) => listening?.close(resolve));
    listening = undefined;

    const answer = await new SshServerConnections(OFFICE_DATA, externalCallsForTests()).hostKeys({
      address: LOCALHOST,
      port,
    });

    expect(answer).toEqual({
      kind: "unreachable",
      reason: `Nothing answers on port ${port}. Is the machine on, and is ssh running?`,
    });
  });

  it("says what answered is no ssh server", async () => {
    const port = await portAnswering((socket) => socket.end("220 mail.example.com ESMTP\r\n"));

    const answer = await new SshServerConnections(OFFICE_DATA, externalCallsForTests()).hostKeys({
      address: LOCALHOST,
      port,
    });

    expect(answer).toEqual({
      kind: "unreachable",
      reason: "It answered, but not as an ssh server.",
    });
  });

  it("says an ssh server gave no host key, whatever it wrote before its name", async () => {
    const port = await portAnswering((socket) => socket.end("Welcome\r\nSSH-2.0-stand-in\r\n"));

    const answer = await new SshServerConnections(OFFICE_DATA, externalCallsForTests()).hostKeys({
      address: LOCALHOST,
      port,
    });

    expect(answer).toEqual({
      kind: "unreachable",
      reason: "It answered as an ssh server, but gave no host key.",
    });
  });
});

describe("SshServerConnections' recorded calls", () => {
  let folder: string;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "office-ssh-calls-"));
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(folder, { recursive: true, force: true });
  });

  /** Connections with `body` run in the place of both ssh and ssh-keyscan. */
  async function connectionsRunning(body: string) {
    for (const program of ["ssh", "ssh-keyscan"]) {
      await writeFile(join(folder, program), `#!/bin/bash\n${body}\n`);
      await chmod(join(folder, program), 0o755);
    }
    vi.stubEnv("PATH", `${folder}:${process.env["PATH"] ?? ""}`);
    const recording = recordingExternalCalls();
    recording.externalCalls.findProjectsWith((hint) =>
      "projectId" in hint ? hint.projectId : undefined,
    );
    const officeData = new OfficeDataDirectory(folder);
    const connections = new SshServerConnections(officeData, recording.externalCalls);
    return { connections, recorded: recording.recorded };
  }

  async function recordedFor(question: GuardQuestion) {
    const { connections, recorded } = await connectionsRunning("exit 0");
    const target = {
      installedAppId: "app-1",
      projectId: "Shop",
      account: "office-shop",
      keyOf: "operations",
      address: LOCALHOST,
      port: 22,
      hostKey: ED25519_KEY,
    } as const;
    await mkdir(serverKeyFiles(new OfficeDataDirectory(folder), "app-1", "operations").folder, {
      recursive: true,
    });
    await connections.ask(target, "a request", 5, { question });
    return recorded.map(({ call }) => call);
  }

  it.each<[GuardQuestion, string, string]>([
    ["check", "check connection", "Shop"],
    ["status", "read status", "Shop"],
    ["logs", "read logs", "Shop"],
  ])("records %s", async (question, operation, project) => {
    expect(await recordedFor(question)).toEqual([{ service: "ssh", operation, project }]);
  });

  it.each<GuardQuestion>(["change", "any-command"])("records nothing of %s", async (question) => {
    expect(await recordedFor(question)).toEqual([]);
  });

  it("records reading host keys, failed when the Server gives none", async () => {
    const port = await portAnswering((socket) => socket.end("SSH-2.0-stand-in\r\n"));
    const giving = await connectionsRunning(
      `echo "${LOCALHOST} ${ED25519_KEY.type} ${ED25519_KEY.key}"`,
    );
    await giving.connections.hostKeys({ address: LOCALHOST, port });
    const silent = await connectionsRunning("exit 1");
    await silent.connections.hostKeys({ address: LOCALHOST, port });

    expect([...giving.recorded, ...silent.recorded]).toMatchObject([
      { call: { service: "ssh", operation: "read host keys" }, failed: false },
      { call: { service: "ssh", operation: "read host keys" }, failed: true },
    ]);
  });
});

describe("hostKeysIn", () => {
  it("reads ssh-keyscan's lines, the ed25519 key first", () => {
    const output = [
      "# 192.168.1.20:22 SSH-2.0-OpenSSH_9.9",
      `192.168.1.20 ${RSA_KEY.type} ${RSA_KEY.key}`,
      `192.168.1.20 ${ED25519_KEY.type} ${ED25519_KEY.key}`,
      "",
    ].join("\n");

    expect(hostKeysIn(output)).toEqual([ED25519_KEY, RSA_KEY]);
  });
});
