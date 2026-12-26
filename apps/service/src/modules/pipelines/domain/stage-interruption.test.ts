import { describe, expect, it } from "vitest";
import { interruptedOutcome } from "./stage-interruption.js";

describe("interruptedOutcome of a run the Routine's cap parked (spec §2.20)", () => {
  it("names the cap when a restart cut its turn short", () => {
    expect(
      interruptedOutcome("pause", [], { cutShortBy: "restart", heldByRoutineCap: true }),
    ).toMatchObject({
      error: expect.stringMatching(/^Parked, as the engine's use passed the Routine's cap\. The/),
      cutShort: true,
      heldByRoutineCap: true,
    });
  });

  it("names the user when their Stop came after the cap", () => {
    const heldByUser = { userId: "u1", name: "Ann Lee" };

    const outcome = interruptedOutcome("stop", [], { heldByUser });

    expect(outcome).toMatchObject({ interrupted: "stop", heldByUser });
    expect(interruptedOutcome("stop", [], { heldByRoutineCap: true })).not.toHaveProperty(
      "heldByRoutineCap",
    );
  });
});
