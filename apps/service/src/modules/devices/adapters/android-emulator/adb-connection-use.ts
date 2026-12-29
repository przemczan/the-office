/** An adb packet's header: its command, two arguments, its payload's length, then two checks. */
const HEADER_BYTES = 24;
const PAYLOAD_LENGTH_OFFSET = 12;
/** The packets with which adb only connects; the first other one, an `OPEN`, is a command's. */
const CONNECTING_COMMANDS: ReadonlySet<string> = new Set(["CNXN", "AUTH"]);

/**
 * Tells one adb connection's use from its making (spec §2.13.1, "What ends it"): The Office itself
 * connects adb to an emulator, which is no use of it, so a connection is in use from the first
 * packet that does more than connect. One gone encrypted (`STLS`) can't be read, and counts as in
 * use from there.
 */
export class AdbConnectionUse {
  inUse = false;
  private header = Buffer.alloc(0);
  private payloadLeft = 0;

  /** Whether the connection is in use, these bytes of adb's to the device included. */
  sentToDevice(bytes: Uint8Array): boolean {
    let rest = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    while (!this.inUse && rest.length > 0) {
      if (this.payloadLeft > 0) {
        const skipped = Math.min(this.payloadLeft, rest.length);
        this.payloadLeft -= skipped;
        rest = rest.subarray(skipped);
        continue;
      }
      const missing = HEADER_BYTES - this.header.length;
      this.header = Buffer.concat([this.header, rest.subarray(0, missing)]);
      rest = rest.subarray(missing);
      if (this.header.length === HEADER_BYTES) this.headerRead();
    }
    return this.inUse;
  }

  private headerRead(): void {
    this.inUse = !CONNECTING_COMMANDS.has(this.header.toString("latin1", 0, 4));
    this.payloadLeft = this.header.readUInt32LE(PAYLOAD_LENGTH_OFFSET);
    this.header = Buffer.alloc(0);
  }
}
