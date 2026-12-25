import { trace } from "@opentelemetry/api";
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
  type ReadableSpan,
} from "@opentelemetry/sdk-trace";
import {
  ExternalCalls,
  type ExternalCallRecorder,
  type NamedExternalCall,
} from "./external-calls.js";

/** For a test of a caller that isn't about its calls: they run and nothing is recorded. */
export function externalCallsForTests(): ExternalCalls {
  return new ExternalCalls(trace.getTracer("test"));
}

export interface RecordedCall {
  readonly call: NamedExternalCall;
  readonly durationMs: number;
  readonly failed: boolean;
}

/**
 * `ExternalCalls` with what it recorded and the spans it ended, for a test of the calls; `recorder`
 * is told of each call too.
 */
export function recordingExternalCalls(recorder?: ExternalCallRecorder): {
  readonly externalCalls: ExternalCalls;
  readonly recorded: RecordedCall[];
  spans(): ReadableSpan[];
} {
  const recorded: RecordedCall[] = [];
  const exporter = new InMemorySpanExporter();
  const provider = new TracerProvider({
    spanProcessors: [new SimpleSpanProcessor({ exporter })],
  });
  const externalCalls = new ExternalCalls(provider.getTracer("test"), {
    recordExternalCall: (call, durationMs, failed) => {
      recorded.push({ call, durationMs, failed });
      recorder?.recordExternalCall(call, durationMs, failed);
    },
  });
  return { externalCalls, recorded, spans: () => exporter.getFinishedSpans() };
}
