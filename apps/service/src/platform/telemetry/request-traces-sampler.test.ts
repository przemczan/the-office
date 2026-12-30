import { context, SpanKind, trace, TraceFlags } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
  type IdGenerator,
} from "@opentelemetry/sdk-trace";
import type { RequestTraces } from "@the-office/contracts";
import { MeterProvider } from "@opentelemetry/sdk-metrics";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requestTracesSampler } from "./request-traces-sampler.js";
import { Telemetry, type TraceRoot } from "./telemetry.js";

// The share is told from the trace id: a low one is kept, a high one isn't.
const KEPT_TRACE = "00000001000000000000000000000000";
const DROPPED_TRACE = "f0000001000000000000000000000000";

/** Gives the trace ids in turn, then the last one again. */
function traceIds(...ids: string[]): IdGenerator {
  let spans = 0;
  return {
    generateTraceId: () => (ids.length > 1 ? ids.shift() : ids[0]) ?? DROPPED_TRACE,
    generateSpanId: () => (++spans).toString(16).padStart(16, "0"),
  };
}

function setUp(requestTraces: RequestTraces, idGenerator?: IdGenerator) {
  const spans = new InMemorySpanExporter();
  const provider = new TracerProvider({
    sampler: requestTracesSampler(requestTraces),
    spanProcessors: [new SimpleSpanProcessor({ exporter: spans })],
    ...(idGenerator && { idGenerator }),
  });
  const tracer = provider.getTracer("test");
  const telemetry = new Telemetry(tracer, new MeterProvider().getMeter("test"));
  /** Work inside an incoming HTTP request's span, as the HTTP instrumentation starts it. */
  const request = <T>(work: () => Promise<T>): Promise<T> =>
    tracer.startActiveSpan("GET /api/tasks", { kind: SpanKind.SERVER }, async (span) => {
      try {
        return await work();
      } finally {
        span.end();
      }
    });
  const names = () => spans.getFinishedSpans().map((span) => span.name);
  return { telemetry, tracer, request, spans, names };
}

const nothing = () => Promise.resolve();

describe("requestTracesSampler", () => {
  beforeAll(() => {
    context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  });

  afterAll(() => {
    context.disable();
  });

  it("keeps about 5 % of the requests' traces with few, and every one with all", async () => {
    const few = setUp("few");
    const all = setUp("all");
    for (let index = 0; index < 4_000; index++) {
      await few.request(nothing);
      await all.request(nothing);
    }

    // Six standard deviations around 200, so it never fails by chance.
    expect(few.names().length).toBeGreaterThan(115);
    expect(few.names().length).toBeLessThan(285);
    expect(all.names()).toHaveLength(4_000);
  });

  it("keeps or leaves out a request's trace whole", async () => {
    const kept = setUp("few", traceIds(KEPT_TRACE));
    const dropped = setUp("few", traceIds(DROPPED_TRACE));

    for (const { request, telemetry } of [kept, dropped]) {
      await request(() => telemetry.inSpan("query", {}, nothing));
    }

    expect(kept.names()).toEqual(["query", "GET /api/tasks"]);
    expect(dropped.names()).toEqual([]);
  });

  it("always keeps a trace no request begins", async () => {
    const { telemetry, tracer, names } = setUp("few", traceIds(DROPPED_TRACE));

    await telemetry.inSpan("scheduled work", {}, nothing);
    tracer.startSpan("git fetch", { kind: SpanKind.CLIENT }).end();

    expect(names()).toEqual(["scheduled work", "git fetch"]);
  });

  it("keeps a Task's trace whole inside a request that isn't kept, begun or joined there", async () => {
    const { telemetry, request, spans } = setUp("few", traceIds(DROPPED_TRACE));
    const walk = (root: TraceRoot | undefined) =>
      request(() =>
        telemetry.inTrace("walk", {}, root, async (_span, begun) => {
          await telemetry.inSpan("stage", {}, () =>
            telemetry.inKeptSpan("engine call", {}, nothing),
          );
          return begun;
        }),
      );

    await walk(await walk(undefined));

    const kept = spans.getFinishedSpans();
    expect(kept.map((span) => span.name)).toEqual([
      "engine call",
      "stage",
      "walk",
      "engine call",
      "stage",
      "walk",
    ]);
    const [call, stage, first, , , again] = kept;
    expect(call?.parentSpanContext?.spanId).toBe(stage?.spanContext().spanId);
    expect(again?.parentSpanContext?.spanId).toBe(first?.spanContext().spanId);
    expect(new Set(kept.map((span) => span.spanContext().traceId)).size).toBe(1);
  });

  it("follows the decision of a caller that sent its own trace", () => {
    const { tracer, names } = setUp("few", traceIds(DROPPED_TRACE));
    for (const [name, traceFlags] of [
      ["sampled", TraceFlags.SAMPLED],
      ["not sampled", TraceFlags.NONE],
    ] as const) {
      const caller = trace.setSpanContext(context.active(), {
        traceId: DROPPED_TRACE,
        spanId: "00000000000000aa",
        traceFlags,
        isRemote: true,
      });
      tracer.startSpan(name, { kind: SpanKind.SERVER }, caller).end();
    }

    expect(names()).toEqual(["sampled"]);
  });

  describe("Telemetry.inKeptSpan", () => {
    it("starts a kept trace of its own inside a request that isn't kept", async () => {
      const { telemetry, request, spans } = setUp("few", traceIds(DROPPED_TRACE, KEPT_TRACE));

      await request(() =>
        telemetry.inKeptSpan("engine call", {}, () => telemetry.inSpan("query", {}, nothing)),
      );

      const [query, call, ...rest] = spans.getFinishedSpans();
      expect(rest).toEqual([]);
      expect(call?.name).toBe("engine call");
      expect(call?.parentSpanContext).toBeUndefined();
      expect(call?.spanContext().traceId).toBe(KEPT_TRACE);
      expect(query?.parentSpanContext?.spanId).toBe(call?.spanContext().spanId);
    });

    it("stays inside a request that is kept", async () => {
      const { telemetry, request, spans } = setUp("few", traceIds(KEPT_TRACE));

      await request(() => telemetry.inKeptSpan("engine call", {}, nothing));

      const [call, outer] = spans.getFinishedSpans();
      expect(call?.parentSpanContext?.spanId).toBe(outer?.spanContext().spanId);
    });
  });
});
