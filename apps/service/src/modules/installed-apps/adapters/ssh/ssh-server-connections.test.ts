import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { OfficeDataDirectory } from "../../../../platform/office-data/office-data-directory.js";
import { ED25519_KEY, RSA_KEY } from "../../domain/server.fixtures.js";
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
    const answer = await new SshServerConnections(OFFICE_DATA).hostKeys({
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

    const answer = await new SshServerConnections(OFFICE_DATA).hostKeys({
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

    const answer = await new SshServerConnections(OFFICE_DATA).hostKeys({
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

    const answer = await new SshServerConnections(OFFICE_DATA).hostKeys({
      address: LOCALHOST,
      port,
    });

    expect(answer).toEqual({
      kind: "unreachable",
      reason: "It answered as an ssh server, but gave no host key.",
    });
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
