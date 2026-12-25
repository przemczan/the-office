import { describe, expect, it } from "vitest";
import {
  ANSWERED,
  failedCall,
  type CallOutcome,
} from "../../../../platform/external-calls/call-outcome.js";
import { StorageFailure } from "../../domain/storage-failure.js";
import { outcomeOfS3Error, storageFailureOf } from "./s3-failures.js";

const SECRET = "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY";

function providerError(name: string, message: string, httpStatusCode?: number): Error {
  return Object.assign(new Error(message), {
    name,
    ...(httpStatusCode !== undefined && { $metadata: { httpStatusCode } }),
  });
}

describe("storageFailureOf", () => {
  it.each([
    [providerError("TimeoutError", "Connection timed out"), "unreachable"],
    [Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }), "unreachable"],
    [providerError("Error", "socket hang up", undefined), "refused-by-the-storage"],
    [providerError("InvalidAccessKeyId", "The key isn't known.", 403), "not-allowed"],
    [providerError("SignatureDoesNotMatch", "The signature doesn't match.", 403), "not-allowed"],
    [providerError("UnknownError", "UnknownError", 403), "not-allowed"],
    [providerError("NoSuchKey", "The key isn't there.", 404), "not-found"],
    [providerError("UnknownError", "UnknownError", 404), "not-found"],
    [
      providerError("PreconditionFailed", "At least one precondition failed.", 412),
      "already-there",
    ],
    [providerError("QuotaExceeded", "The bucket's quota is used up.", 403), "full"],
    [
      providerError("InternalError", "We encountered an internal error.", 500),
      "refused-by-the-storage",
    ],
  ])("answers %s as %s", (error, kind) => {
    expect(storageFailureOf(error, SECRET).kind).toBe(kind);
  });

  it("keeps the provider's message, with its status when the message lacks it", () => {
    expect(
      storageFailureOf(providerError("InternalError", "Try again later.", 500), SECRET),
    ).toEqual(new StorageFailure("refused-by-the-storage", "Try again later. (HTTP 500)"));
  });

  it("hides the secret access key wherever the message holds it", () => {
    const failure = storageFailureOf(
      providerError(
        "SignatureDoesNotMatch",
        `Signed with ${SECRET}; expected another than ${SECRET}.`,
        403,
      ),
      SECRET,
    );

    expect(failure.message).toBe(
      "Signed with [hidden]; expected another than [hidden]. (HTTP 403)",
    );
  });

  it("answers a bucket that isn't there as unreachable, naming it and where it was looked for", () => {
    const missing = providerError("NoSuchBucket", `No bucket; signed with ${SECRET}.`, 404);

    expect(
      storageFailureOf(missing, SECRET, {
        bucket: "files",
        endpoint: "https://s3.example.com",
        region: "eu-central-1",
      }),
    ).toEqual(
      new StorageFailure(
        "unreachable",
        "The bucket files doesn't exist at https://s3.example.com. Create it there first.",
      ),
    );
    expect(storageFailureOf(missing, SECRET, { bucket: "files", region: "eu-west-1" })).toEqual(
      new StorageFailure(
        "unreachable",
        "The bucket files doesn't exist at AWS S3 in eu-west-1. Create it there first.",
      ),
    );
  });

  it("answers a failure of the port's own as it is", () => {
    const failure = new StorageFailure("not-found", "There is nothing at notes.txt.");

    expect(storageFailureOf(failure, SECRET)).toBe(failure);
  });
});

describe("outcomeOfS3Error", () => {
  it.each<[Error, CallOutcome]>([
    [providerError("NoSuchKey", "The key isn't there.", 404), ANSWERED],
    [providerError("PreconditionFailed", "Taken.", 412), ANSWERED],
    [providerError("QuotaExceeded", "Used up.", 403), ANSWERED],
    [providerError("InvalidAccessKeyId", "Unknown.", 403), failedCall("refused sign-in")],
    [providerError("UnknownError", "UnknownError", 403), failedCall("refused sign-in")],
    [providerError("ServiceUnavailable", "Later.", 503), failedCall("HTTP 503")],
    [providerError("SlowDown", "Slower.", 429), failedCall("HTTP 429")],
    [providerError("RequestTimeout", "Too slow.", 400), failedCall("timed out")],
    [providerError("TimeoutError", "Connection timed out"), failedCall("timed out")],
    [
      Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }),
      failedCall("unreachable"),
    ],
  ])("counts %s", (error, outcome) => {
    expect(outcomeOfS3Error(error)).toEqual(outcome);
  });
});
