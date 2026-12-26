import { describe, expect, it } from "vitest";
import { goingOnInOrder, holderOf, type StartedExperiment } from "./experiment-start.js";
import { NO_HOLD } from "./experiment-hold.js";
import type { ExperimentState } from "./experiment.js";

const NOW = new Date("2026-12-26T10:00:00Z");
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

/** One started `minutes` from now, held by itself until `heldUntil` minutes from now. */
function started(
  id: string,
  minutes: number,
  { state = "held", heldUntil }: { state?: ExperimentState; heldUntil?: number } = {},
): StartedExperiment {
  return {
    experiment: { id, title: id, state },
    start: { startedAt: at(minutes) },
    progress: {
      hold:
        heldUntil === undefined
          ? NO_HOLD
          : { reason: "Usage window used up", until: at(heldUntil), heldFor: null },
    },
  } as StartedExperiment;
}

describe("those going on", () => {
  it("come in the order they were started", () => {
    const all = [
      started("ended", -50, { state: "ended" }),
      started("waiting on its window", -40, { heldUntil: 5 }),
      started("later", -10),
      started("earlier", -20, { state: "running" }),
    ];
    expect(goingOnInOrder(all).map(({ experiment }) => experiment.id)).toEqual([
      "waiting on its window",
      "earlier",
      "later",
    ]);
  });
});

function holder(of: StartedExperiment, all: StartedExperiment[], alarmIsOn = false) {
  return holderOf(of, all, { alarmIsOn, now: NOW })?.reason ?? null;
}

describe("what holds an Experiment", () => {
  const first = started("First", -30);
  const second = started("Second", -20);
  it("is nothing while it isn't Held, or is next", () => {
    expect(holder(started("First", -30, { state: "running" }), [second], true)).toBeNull();
    expect(holder(first, [first, second])).toBeNull();
  });

  it("is the fire alarm before anything else, then its own hold", () => {
    const own = started("Own", -40, { heldUntil: 5 });
    expect(holder(own, [own, first], true)).toBe("Held by the fire alarm");
    expect(holder(own, [own, first])).toBe("Usage window used up");
  });

  it("is the one started first", () => {
    expect(holder(second, [first, second])).toBe("Waiting for First, which started first");
  });

  it("is the running try of one started later, which goes first", () => {
    const running = started("Second", -20, { state: "running" });
    expect(holder(first, [first, running])).toBe("Waiting for Second to finish its try");
  });
});
