import { SpanKind } from "@opentelemetry/api";
import {
  AlwaysOnSampler,
  ParentBasedSampler,
  TraceIdRatioBasedSampler,
  type Sampler,
} from "@opentelemetry/sdk-trace";
import { REQUEST_TRACES_KEPT, type RequestTraces } from "@the-office/contracts";

/**
 * Which traces are exported (spec §5.2, Which traces are kept): with `few`, REQUEST_TRACES_KEPT of
 * those an incoming HTTP request begins, and with either every one anything else begins, such as a
 * Task's. A span inside another follows it, so a trace is kept or left out whole; work inside a
 * request whose trace must be kept starts one of its own (`Telemetry.inTrace`, `inKeptSpan`).
 */
export function requestTracesSampler(requestTraces: RequestTraces): Sampler {
  return new ParentBasedSampler({
    root: requestTraces === "all" ? new AlwaysOnSampler() : new FewRequestsSampler(),
  });
}

/** For a trace's first span: a request's by its trace id's share, any other always. */
class FewRequestsSampler implements Sampler {
  private readonly requests: Sampler = new TraceIdRatioBasedSampler(REQUEST_TRACES_KEPT);
  private readonly others: Sampler = new AlwaysOnSampler();

  shouldSample(...span: Parameters<Sampler["shouldSample"]>): ReturnType<Sampler["shouldSample"]> {
    const [context, traceId, name, kind, attributes, links] = span;
    const sampler = kind === SpanKind.SERVER ? this.requests : this.others;
    return sampler.shouldSample(context, traceId, name, kind, attributes, links);
  }

  toString(): string {
    return `FewRequests{requests=${this.requests.toString()}, others=${this.others.toString()}}`;
  }
}
