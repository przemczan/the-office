import { describe, expect, it } from "vitest";
import { AdbConnectionUse } from "./adb-connection-use.js";

function packet(command: string, payload = ""): Buffer {
  const header = Buffer.alloc(24);
  header.write(command, "latin1");
  header.writeUInt32LE(payload.length, 12);
  return Buffer.concat([header, Buffer.from(payload)]);
}

const CONNECTING = Buffer.concat([
  packet("CNXN", "host::features=shell_v2"),
  packet("AUTH", "key"),
]);

describe("the use of an adb connection", () => {
  it("isn't its connecting, however long it stays open", () => {
    const use = new AdbConnectionUse();

    expect(use.sentToDevice(CONNECTING)).toBe(false);
    expect(use.inUse).toBe(false);
  });

  it("begins with the first command, and goes on with every byte after", () => {
    const use = new AdbConnectionUse();
    use.sentToDevice(CONNECTING);

    expect(use.sentToDevice(packet("OPEN", "shell:ls\0"))).toBe(true);
    expect(use.sentToDevice(Buffer.from("half a pack"))).toBe(true);
  });

  it("is read however the bytes are cut, a payload that names a command included", () => {
    const use = new AdbConnectionUse();
    const connecting = Buffer.concat([CONNECTING, packet("AUTH", "OPEN".repeat(20))]);

    for (const byte of connecting) expect(use.sentToDevice(Uint8Array.of(byte))).toBe(false);
    const told = [...packet("OPEN")].map((byte) => use.sentToDevice(Uint8Array.of(byte)));

    expect(told.indexOf(true)).toBe(23);
  });

  it("begins where the connection goes encrypted, as it can't be read from there", () => {
    const use = new AdbConnectionUse();

    expect(use.sentToDevice(packet("STLS"))).toBe(true);
  });
});
