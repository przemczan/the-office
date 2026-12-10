import { once } from "node:events";
import { createConnection, createServer, type AddressInfo, type Socket } from "node:net";
import { Readable } from "node:stream";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { failureKind } from "../../ports/files-space-storage.contract.js";
import { hostAndPort } from "./smb-session.js";
import {
  requiredSmbConnection,
  SMB_TESTS_SKIPPED,
  TestShare,
  testSmbConnection,
  type SmbConnection,
} from "./smb-storage.fixtures.js";

const connection = testSmbConnection();

/**
 * A TCP proxy between the adapter and the test server that a test can hold, so a call is under way
 * with no answer, then cut, as a network dropping the connection would.
 */
class CuttableProxy {
  private readonly sockets = new Set<Socket>();
  private holding = false;
  private onHeld: (() => void) | undefined;
  private readonly server = createServer((incoming) => {
    const outgoing = createConnection(this.target.port, this.target.host);
    for (const socket of [incoming, outgoing]) {
      this.sockets.add(socket);
      socket.on("close", () => this.sockets.delete(socket));
      socket.on("error", () => {
        incoming.destroy();
        outgoing.destroy();
      });
    }
    incoming.on("data", (bytes: Buffer) => {
      if (!this.holding) {
        outgoing.write(bytes);
        return;
      }
      this.onHeld?.();
    });
    outgoing.pipe(incoming);
  });

  constructor(private readonly target: { host: string; port: number }) {}

  async listen(): Promise<string> {
    this.server.listen(0, "127.0.0.1");
    await once(this.server, "listening");
    return `127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  /** Holds whatever the adapter sends from now on, resolving once a call's request is held. */
  hold(): Promise<void> {
    this.holding = true;
    return new Promise((resolve) => {
      this.onHeld = resolve;
    });
  }

  /** Cuts every connection, then lets new ones through. */
  cut(): void {
    for (const socket of this.sockets) socket.destroy();
    this.holding = false;
    this.onHeld = undefined;
  }

  async close(): Promise<void> {
    this.cut();
    this.server.close();
    await once(this.server, "close");
  }
}

describe.skipIf(connection === undefined)(
  `SmbStorage through a cut connection${connection === undefined ? ` (${SMB_TESTS_SKIPPED})` : ""}`,
  () => {
    let smb: SmbConnection;
    let share: TestShare;
    let proxy: CuttableProxy | undefined;

    beforeAll(() => {
      smb = requiredSmbConnection();
      share = new TestShare(smb, smb.signedShare);
    });

    afterEach(async () => {
      await proxy?.close();
      proxy = undefined;
      await share.cleanUp();
    });

    it("fails the call under way as unreachable, then connects again for the next", async () => {
      proxy = new CuttableProxy(hostAndPort(smb.server));
      const storage = share.open({ ...(await share.options()), server: await proxy.listen() });
      const token = await storage.beginWrite("before.txt", {
        mode: "if-free",
        size: 2,
        partSize: 2,
      });
      await storage.writePart(token, 1, Readable.from([Buffer.from("ok")]));
      await storage.completeWrite(token);

      const held = proxy.hold();
      const underWay = storage.list("");
      await held;
      proxy.cut();

      expect(await failureKind(underWay)).toBe("unreachable");
      expect((await storage.list("")).entries.map((entry) => entry.name)).toEqual(["before.txt"]);
    });
  },
);
