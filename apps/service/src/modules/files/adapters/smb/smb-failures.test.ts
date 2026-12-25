import { SmbAuthError, SmbError, SmbProtocolError } from "@clinth/smb3-client";
import { describe, expect, it } from "vitest";
import {
  ANSWERED,
  failedCall,
  type CallOutcome,
} from "../../../../platform/external-calls/call-outcome.js";
import { StorageFailure } from "../../domain/storage-failure.js";
import { outcomeOfSmbError, storageFailureOf } from "./smb-failures.js";

const PASSWORD = "s3cret-pass";

function status(code: number, message = "the server said no"): SmbError {
  return new SmbError({ status: code, message });
}

describe("storageFailureOf", () => {
  it.each([
    [0xc0000022, "not-allowed"], // access denied
    [0xc000006d, "not-allowed"], // logon failure
    [0xc0000043, "not-allowed"], // sharing violation
    [0xc0000054, "not-allowed"], // lock conflict
    [0xc000007f, "full"], // disk full
    [0xc0000034, "not-found"], // object name not found
    [0xc000003a, "not-found"], // object path not found
    [0xc00000cc, "not-found"], // a share that isn't there
    [0xc0000035, "already-there"], // name collision
    [0xc0000203, "unreachable"], // session deleted
    [0xc0000101, "refused-by-the-storage"], // directory not empty
  ])("answers NT status %s as %s", (code, kind) => {
    expect(storageFailureOf(status(code), PASSWORD).kind).toBe(kind);
  });

  it("answers a connection closed, cut or timed out as unreachable", () => {
    const closed = new SmbProtocolError({ status: 0, message: "connection closed" });
    const cut = Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" });

    expect(storageFailureOf(closed, PASSWORD).kind).toBe("unreachable");
    expect(storageFailureOf(cut, PASSWORD).kind).toBe("unreachable");
  });

  it("answers a refusal with no status of the server's as refused by the storage", () => {
    const refusal = new SmbError({ status: 0, message: "share requires encryption" });

    expect(storageFailureOf(refusal, PASSWORD).kind).toBe("refused-by-the-storage");
  });

  it("answers an error while connecting as unreachable, but refused credentials as not allowed", () => {
    expect(storageFailureOf(new Error("socket hang up"), PASSWORD, true).kind).toBe("unreachable");
    const refused = new SmbAuthError({ status: 0xc000006d, message: "SESSION_SETUP failed" });
    expect(storageFailureOf(refused, PASSWORD, true).kind).toBe("not-allowed");
  });

  it("marks the Files space Unreachable for a refused sign-in, never for one file's access or lock", () => {
    expect(storageFailureOf(status(0xc000006d), PASSWORD).marksUnreachable).toBe(true);
    expect(storageFailureOf(status(0xc0000234), PASSWORD).marksUnreachable).toBe(true);
    expect(storageFailureOf(status(0xc0000022), PASSWORD, true).marksUnreachable).toBe(true);
    expect(storageFailureOf(status(0xc0000022), PASSWORD).marksUnreachable).toBe(false);
    expect(storageFailureOf(status(0xc0000043), PASSWORD).marksUnreachable).toBe(false);
    expect(storageFailureOf(status(0xc0000054), PASSWORD).marksUnreachable).toBe(false);
  });

  it("keeps the server's message with its status, without the password", () => {
    const failure = storageFailureOf(
      status(0xc0000022, `access denied for office-test:${PASSWORD}`),
      PASSWORD,
    );

    expect(failure.message).toContain("access denied for office-test:");
    expect(failure.message).toContain("STATUS_ACCESS_DENIED");
    expect(failure.message).not.toContain(PASSWORD);
  });

  it("passes a failure of the port's on as it is", () => {
    const failure = new StorageFailure("full", "No room.");

    expect(storageFailureOf(failure, PASSWORD)).toBe(failure);
  });
});

describe("outcomeOfSmbError", () => {
  it.each<[string, unknown, CallOutcome]>([
    ["object name not found", status(0xc0000034), ANSWERED],
    ["name collision", status(0xc0000035), ANSWERED],
    ["one file's access", status(0xc0000022), ANSWERED],
    ["a refusal of the adapter's own", new StorageFailure("full", "No room."), ANSWERED],
    ["logon failure", status(0xc000006d), failedCall("refused sign-in")],
    ["session deleted", status(0xc0000203), failedCall("unreachable")],
    ["I/O timeout", status(0xc00000b5), failedCall("timed out")],
    ["insufficient server resources", status(0xc0000205), failedCall("server error")],
    [
      "a connection cut",
      new SmbProtocolError({ status: 0, message: "connection closed" }),
      failedCall("unreachable"),
    ],
  ])("counts %s", (_name, error, outcome) => {
    expect(outcomeOfSmbError(error)).toEqual(outcome);
  });

  it("counts access denied, and an error with no code, while connecting", () => {
    expect(outcomeOfSmbError(status(0xc0000022), true)).toEqual(failedCall("refused sign-in"));
    expect(outcomeOfSmbError(new Error("connect timeout"), true)).toEqual(
      failedCall("unreachable"),
    );
  });
});
