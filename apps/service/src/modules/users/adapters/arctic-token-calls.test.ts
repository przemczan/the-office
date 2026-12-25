import {
  ArcticFetchError,
  OAuth2RequestError,
  UnexpectedErrorResponseBodyError,
  UnexpectedResponseError,
} from "arctic";
import { describe, expect, it } from "vitest";
import {
  ANSWERED,
  failedCall,
  type CallOutcome,
} from "../../../platform/external-calls/call-outcome.js";
import { recordingExternalCalls } from "../../../platform/external-calls/external-calls.fixtures.js";
import { outcomeOfArcticError, requestTokens } from "./arctic-token-calls.js";

function refused(code: string): OAuth2RequestError {
  return new OAuth2RequestError(code, null, null, null);
}

const refusedConnection = new TypeError("fetch failed", {
  cause: Object.assign(new Error("connect"), { code: "ECONNREFUSED" }),
});

describe("outcomeOfArcticError", () => {
  it.each<[string, unknown, CallOutcome]>([
    ["a refused code", refused("invalid_grant"), ANSWERED],
    ["a refused client", refused("invalid_client"), failedCall("refused sign-in")],
    ["no connection", new ArcticFetchError(refusedConnection), failedCall("unreachable")],
    [
      "a timeout",
      new ArcticFetchError(new DOMException("late", "TimeoutError")),
      failedCall("timed out"),
    ],
    ["HTTP 400 without OAuth's words", new UnexpectedResponseError(400), ANSWERED],
    ["HTTP 401", new UnexpectedErrorResponseBodyError(401, {}), failedCall("HTTP 401")],
    ["HTTP 429", new UnexpectedResponseError(429), failedCall("HTTP 429")],
    ["HTTP 503", new UnexpectedResponseError(503), failedCall("HTTP 503")],
  ])("counts %s", (_name, error, outcome) => {
    expect(outcomeOfArcticError(error)).toEqual(outcome);
  });
});

describe("requestTokens", () => {
  it("throws arctic's error unchanged", async () => {
    const { externalCalls, recorded } = recordingExternalCalls();
    const failure = refused("invalid_grant");

    await expect(
      requestTokens(externalCalls, "OpenID Connect sign-in", () => Promise.reject(failure)),
    ).rejects.toBe(failure);
    expect(recorded).toMatchObject([
      {
        call: { service: "Sign-in provider", operation: "OpenID Connect sign-in" },
        failed: false,
      },
    ]);
  });
});
