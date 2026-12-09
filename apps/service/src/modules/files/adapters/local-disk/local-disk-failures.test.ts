import { describe, expect, it } from "vitest";
import { StorageFailure } from "../../domain/storage-failure.js";
import { storageFailureOf } from "./local-disk-failures.js";

function errnoError(code: string): Error {
  return Object.assign(new Error(`${code}: what the system said, open '/files/a.txt'`), { code });
}

describe("storageFailureOf", () => {
  it.each([
    ["ENOENT", "not-found"],
    ["EEXIST", "already-there"],
    ["ENOTEMPTY", "already-there"],
    ["EACCES", "not-allowed"],
    ["EPERM", "not-allowed"],
    ["ENOSPC", "full"],
    ["EDQUOT", "full"],
    ["EIO", "unreachable"],
    ["ENOTCONN", "unreachable"],
    ["ESTALE", "unreachable"],
    ["EHOSTDOWN", "unreachable"],
    ["EISDIR", "refused-by-the-storage"],
    ["EINVAL", "refused-by-the-storage"],
  ])("answers %s as %s, keeping the storage's message", (code, kind) => {
    const failure = storageFailureOf(errnoError(code));

    expect(failure).toBeInstanceOf(StorageFailure);
    expect(failure.kind).toBe(kind);
    expect(failure.storageMessage).toBe(`${code}: what the system said, open '/files/a.txt'`);
  });

  it("answers an error with no errno as refused by the storage, and a storage failure as it is", () => {
    expect(storageFailureOf(new Error("odd")).kind).toBe("refused-by-the-storage");
    const failure = new StorageFailure("full", "No space");
    expect(storageFailureOf(failure)).toBe(failure);
  });
});
