import { execFile } from "node:child_process";
import { context, SpanKind, SpanStatusCode, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ABORTED,
  ANSWERED,
  failedCall,
  outcomeOfError,
  outcomeOfHttp,
  outcomeOfProgram,
  type CallOutcome,
} from "./call-outcome.js";
import type { ExternalCall } from "./external-calls.js";
import { recordingExternalCalls } from "./external-calls.fixtures.js";

const FETCH: ExternalCall = { service: "git", operation: "fetch" };

const caused = (code: string) =>
  new TypeError("fetch failed", { cause: Object.assign(new Error(code), { code }) });

const ran = (
  program: string,
  programArguments: string[],
  options: { timeout?: number; signal?: AbortSignal } = {},
): Promise<CallOutcome> =>
  new Promise((resolve) => {
    execFile(program, programArguments, options, (error) =>
      resolve(outcomeOfProgram(error, options.signal)),
    );
  });

describe("ExternalCalls", () => {
  // Without a context manager, the active span is not carried across awaits.
  beforeAll(() => {
    context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  });

  afterAll(() => {
    context.disable();
  });

  it("records an answered call with its Project, in a client span its work runs in", async () => {
    const { externalCalls, recorded, spans } = recordingExternalCalls();
    externalCalls.findProjectsWith((hint) => ("folder" in hint ? "Shop" : undefined));

    const activeInside = await externalCalls.run({ ...FETCH, project: { folder: "/shop" } }, () =>
      Promise.resolve(trace.getActiveSpan()),
    );

    expect(recorded).toEqual([
      {
        call: { service: "git", operation: "fetch", project: "Shop" },
        durationMs: expect.any(Number) as number,
        failed: false,
      },
    ]);
    const [span] = spans();
    expect(span?.name).toBe("git fetch");
    expect(span?.kind).toBe(SpanKind.CLIENT);
    expect(span?.attributes).toEqual({
      "office.external_call.service": "git",
      "office.external_call.operation": "fetch",
      "office.external_call.outcome": "answered",
      "office.project": "Shop",
    });
    expect(activeInside?.spanContext()).toEqual(span?.spanContext());
  });

  it("rethrows a failure unchanged and puts only a fixed reason on the span", async () => {
    const { externalCalls, recorded, spans } = recordingExternalCalls();
    const failure = new Error("fatal: https://user:s3cret@example.com/shop.git not found");

    await expect(externalCalls.run(FETCH, () => Promise.reject(failure))).rejects.toBe(failure);

    expect(recorded[0]).toMatchObject({ failed: true });
    const [span] = spans();
    expect(span?.status).toEqual({ code: SpanStatusCode.ERROR });
    expect(span?.events).toEqual([]);
    expect(span?.attributes["office.external_call.reason"]).toBe("other failure");
  });

  it("counts a call as its work says, whether it returns or throws", async () => {
    const { externalCalls, recorded } = recordingExternalCalls();

    const answer = await externalCalls.run(FETCH, (sayOutcome) => {
      sayOutcome(failedCall("exit code 128"));
      return Promise.resolve(128);
    });
    await externalCalls
      .run(FETCH, (sayOutcome) => {
        sayOutcome(ABORTED);
        return Promise.reject(new Error("stopped"));
      })
      .catch(() => undefined);

    expect(answer).toBe(128);
    expect(recorded.map(({ failed }) => failed)).toEqual([true, false]);
  });

  it("takes an operation only from its service's list", () => {
    // @ts-expect-error A free string is no operation.
    const free: ExternalCall = { service: "git", operation: "fetch https://example.com" };
    // @ts-expect-error An operation of another service.
    const another: ExternalCall = { service: "git", operation: "read issue" };
    expect([free, another]).toHaveLength(2);
  });
});

describe("outcomeOfHttp", () => {
  it.each<[number, Record<string, string>, CallOutcome]>([
    [200, {}, ANSWERED],
    [304, {}, ANSWERED],
    [403, {}, ANSWERED],
    [404, {}, ANSWERED],
    [422, {}, ANSWERED],
    [401, {}, failedCall("HTTP 401")],
    [403, { "x-ratelimit-remaining": "0" }, failedCall("HTTP 403")],
    [403, { "retry-after": "60" }, failedCall("HTTP 403")],
    [429, {}, failedCall("HTTP 429")],
    [503, {}, failedCall("HTTP 503")],
  ])("counts %i with %o", (status, headers, outcome) => {
    expect(outcomeOfHttp({ status, headers: new Headers(headers) })).toEqual(outcome);
  });
});

describe("outcomeOfError", () => {
  it.each<[string, unknown, CallOutcome]>([
    ["a timeout", new DOMException("late", "TimeoutError"), failedCall("timed out")],
    ["a connect timeout", caused("UND_ERR_CONNECT_TIMEOUT"), failedCall("timed out")],
    ["an unknown host", caused("ENOTFOUND"), failedCall("unreachable")],
    ["a refused certificate", caused("CERT_HAS_EXPIRED"), failedCall("unreachable")],
    ["a call its caller aborted", new DOMException("stop", "AbortError"), ABORTED],
    ["anything else", new Error("?"), failedCall("other failure")],
  ])("counts %s", (_name, error, outcome) => {
    expect(outcomeOfError(error)).toEqual(outcome);
  });
});

describe("outcomeOfProgram", () => {
  it("tells an exit code, a timeout, an abort and a program that couldn't start apart", async () => {
    expect(await ran("true", [])).toEqual(ANSWERED);
    expect(await ran("sh", ["-c", "exit 128"])).toEqual(failedCall("exit code 128"));
    expect(await ran("sleep", ["5"], { timeout: 50 })).toEqual(failedCall("timed out"));
    expect(await ran("no-such-program", [])).toEqual(failedCall("couldn't start"));
    expect(await ran("sleep", ["5"], { signal: AbortSignal.abort() })).toEqual(ABORTED);
    expect(await ran("sleep", ["5"], { signal: AbortSignal.timeout(50) })).toEqual(
      failedCall("timed out"),
    );
  });
});
