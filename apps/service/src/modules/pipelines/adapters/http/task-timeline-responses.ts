import type { TaskTimeline as TaskTimelineResponse } from "@the-office/contracts";
import type { TaskTimeline, TimelineStart, TimelineStretch } from "../../domain/task-timeline.js";

export function toTaskTimelineResponse({ stages, starts }: TaskTimeline): TaskTimelineResponse {
  return { stages: [...stages], starts: starts.map(toStartResponse) };
}

function toStartResponse(start: TimelineStart): TimelineStartResponse {
  const { number, running, startedOver, planning, stretches, partlyKept } = start;
  return {
    number,
    ...toPeriodResponse(start),
    running,
    startedOver: startedOver ? { by: startedOver.by, at: startedOver.at.toISOString() } : null,
    planning: planning.map(toPeriodResponse),
    stretches: stretches.map(toStretchResponse),
    partlyKept,
  };
}

type TimelineStartResponse = TaskTimelineResponse["starts"][number];

function toStretchResponse(stretch: TimelineStretch): TimelineStartResponse["stretches"][number] {
  const { kind, stageKey, round, what, also, opens } = stretch;
  return {
    kind,
    ...toPeriodResponse(stretch),
    stageKey: stageKey ?? null,
    round: round ?? null,
    what,
    also: also.map((held) => ({ kind: held.kind, ...toPeriodResponse(held), what: held.what })),
    opens: opens ?? null,
  };
}

function toPeriodResponse({ from, to }: { readonly from: Date; readonly to: Date }): {
  from: string;
  to: string;
} {
  return { from: from.toISOString(), to: to.toISOString() };
}
