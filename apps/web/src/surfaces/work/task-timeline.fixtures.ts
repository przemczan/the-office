import type { TaskTimeline, TimelineStart, TimelineStretch } from "@the-office/contracts";

/** Tue 22 Dec 2026 at `clock` in the reader's time zone, or `days` later. */
export function at(clock: string, days = 0): string {
  const [hours = 0, minutes = 0] = clock.split(":").map(Number);
  return new Date(2026, 11, 22 + days, hours, minutes).toISOString();
}

/** The reader's time, on the fixtures' day: words leave the year out only within the same year. */
export const READ_AT = at("16:00");

export const IMPLEMENT_RUN = "8f0b1a52-3c1e-4a4e-9d0e-1f5b6c7d8e01";
export const DECISION = "8f0b1a52-3c1e-4a4e-9d0e-1f5b6c7d8e02";
export const DEVELOPERS_THREAD = "8f0b1a52-3c1e-4a4e-9d0e-1f5b6c7d8e03";

export const TIMELINE_STAGES: TaskTimeline["stages"] = [
  { key: "implement", name: "Implement", kind: "agent" },
  { key: "tests", name: "Tests", kind: "script" },
  { key: "gate", name: "Your review", kind: "gate" },
  { key: "publish", name: "Publish", kind: "publish" },
];

export function aStretch(
  kind: TimelineStretch["kind"],
  from: string,
  to: string,
  fields: Partial<TimelineStretch> = {},
): TimelineStretch {
  return {
    kind,
    from,
    to,
    stageKey: "implement",
    round: 1,
    what: "It ran.",
    also: [],
    opens: null,
    ...fields,
  };
}

/** Queued, two rounds of Implement with a Decision between them, and a long Gate: 6 h 12 min. */
export function aStart(fields: Partial<TimelineStart> = {}): TimelineStart {
  return {
    number: 1,
    from: at("09:12"),
    to: at("15:24"),
    running: false,
    startedOver: null,
    planning: [{ from: at("08:00"), to: at("08:48") }],
    stretches: [
      aStretch("queued", at("09:12"), at("09:30"), {
        stageKey: null,
        round: null,
        what: "The Project already ran its limit of Tasks.",
      }),
      aStretch("working", at("09:30"), at("10:00"), {
        opens: { kind: "run", runId: IMPLEMENT_RUN, stageKey: "implement" },
      }),
      aStretch("waiting-on-you", at("10:00"), at("10:52"), {
        what: "Jim asked you which column to sort by.",
        opens: { kind: "decision", threadId: DEVELOPERS_THREAD, decisionId: DECISION },
      }),
      aStretch("waiting-on-you", at("10:52"), at("14:11"), {
        stageKey: "gate",
        what: "You sent it back to Implement.",
      }),
      aStretch("retrying", at("14:11"), at("14:31"), { round: 2 }),
      aStretch("paused", at("14:31"), at("15:24"), {
        round: 2,
        also: [
          {
            kind: "waiting-on-you",
            from: at("14:40"),
            to: at("15:00"),
            what: "Jim asked you something.",
          },
        ],
      }),
    ],
    partlyKept: false,
    ...fields,
  };
}

export function aTimeline(starts: readonly TimelineStart[] = [aStart()]): TaskTimeline {
  return { stages: TIMELINE_STAGES, starts: [...starts] };
}
