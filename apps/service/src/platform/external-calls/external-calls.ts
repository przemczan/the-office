import {
  context,
  SpanKind,
  SpanStatusCode,
  trace,
  type Span,
  type Tracer,
} from "@opentelemetry/api";
import { ANSWERED, outcomeOfError, type CallOutcome } from "./call-outcome.js";
import type { ExternalCallName } from "./external-call-names.js";

/** What a caller knows of the Project its call is for. */
export type ProjectHint =
  /** A folder of the Project's: its repository, a worktree or a folder inside one. */
  | { readonly folder: string }
  /** A repository by its owner and name on GitHub. */
  | { readonly repository: { readonly owner: string; readonly name: string } }
  | { readonly projectId: string };

/**
 * Finds a call's Project by name from memory alone: never a query and never git, as it is asked
 * on every call. Undefined when none or more than one fits.
 */
export type ProjectNameLookup = (hint: ProjectHint) => string | undefined;

export type ExternalCall = ExternalCallName & { readonly project?: ProjectHint | undefined };

/** A call as recorded, its Project by name; undefined when it is for none The Office knows. */
export type NamedExternalCall = ExternalCallName & { readonly project: string | undefined };

/** Takes each call as it ends: the System health recorder. */
export interface ExternalCallRecorder {
  recordExternalCall(call: NamedExternalCall, durationMs: number, failed: boolean): void;
}

/** Says how the call counts, for what its return or its error doesn't tell; the last one counts. */
export type SayOutcome = (outcome: CallOutcome) => void;

/**
 * Runs each call The Office makes to another machine (glossary, External call): times it, records
 * it for System health and puts it in a client span of its own under the active one. It keeps only
 * names, the outcome and a fixed reason: an error's message or stack can hold an address or a
 * token, so neither reaches the span. The work's result or error comes back unchanged.
 */
export class ExternalCalls {
  private projectNameOf: ProjectNameLookup = () => undefined;

  constructor(
    private readonly tracer: Tracer,
    private readonly recorder?: ExternalCallRecorder,
  ) {}

  /** The Projects module gives its lookup here, as the platform knows no module. */
  findProjectsWith(lookup: ProjectNameLookup): void {
    this.projectNameOf = lookup;
  }

  /**
   * Runs `work` as `call`, which ends as `work` does. It counts as answered when `work` returns and
   * by its error when it throws, unless `work` says otherwise.
   */
  async run<Result>(
    { service, operation, project: hint }: ExternalCall,
    work: (sayOutcome: SayOutcome) => Promise<Result>,
  ): Promise<Result> {
    const project = hint && this.projectNameOf(hint);
    const call = { service, operation, project } as NamedExternalCall;
    const span = this.tracer.startSpan(`${service} ${operation}`, {
      kind: SpanKind.CLIENT,
      attributes: {
        "office.external_call.service": service,
        "office.external_call.operation": operation,
        ...(project !== undefined && { "office.project": project }),
      },
    });
    const startedAt = performance.now();
    let said: CallOutcome | undefined;
    try {
      const result = await context.with(trace.setSpan(context.active(), span), () =>
        work((outcome) => (said = outcome)),
      );
      said ??= ANSWERED;
      return result;
    } catch (error) {
      said ??= outcomeOfError(error);
      throw error;
    } finally {
      this.end(call, span, performance.now() - startedAt, said ?? ANSWERED);
    }
  }

  private end(call: NamedExternalCall, span: Span, durationMs: number, outcome: CallOutcome): void {
    const failed = outcome.kind === "failed";
    span.setAttribute("office.external_call.outcome", outcome.kind);
    if (failed) {
      span.setAttribute("office.external_call.reason", outcome.reason);
      span.setStatus({ code: SpanStatusCode.ERROR });
    }
    span.end();
    this.recorder?.recordExternalCall(call, durationMs, failed);
  }
}
