import { describe, expect, it } from "vitest";
import {
  changedRoutine,
  confirmedRoutine,
  NEW_ROUTINE_FIELDS,
  newRoutine,
  switchedOff,
  switchedOn,
  switchOnProblems,
  type Routine,
  type RoutineFields,
} from "./routine.js";
import { RoutineRefused } from "./routine-refused.js";

const MADE = new Date("2026-12-01T09:00:00Z");
const LATER = new Date("2026-12-02T09:00:00Z");
const ANN = { userId: "user-ann", name: "Ann Lee" };

function aRoutine(fields: Partial<RoutineFields> = {}): Routine {
  return newRoutine(
    "routine-1",
    "shop",
    {
      ...NEW_ROUTINE_FIELDS,
      title: "Dependency updates",
      pipelineId: "standard",
      plan: "Update them.",
      definitionOfDone: ["Every dependency is current."],
      ...fields,
    },
    MADE,
  );
}

function anOnRoutine(): Routine {
  return switchedOn(confirmedRoutine(aRoutine(), { by: ANN, at: MADE }, MADE), MADE);
}

const byUser = { byAgent: false, now: LATER };

describe("a new Routine", () => {
  it("is Off and Not confirmed", () => {
    expect(aRoutine()).toMatchObject({ onSince: undefined, confirmation: undefined });
  });

  it("is refused with every reason for what can't be saved", () => {
    const unsavable = {
      title: " ",
      filesToChange: ["../other"],
      usageCap: { fiveHour: 52, sevenDay: 80, dailyCap: 0 },
    };

    expect(() => aRoutine(unsavable)).toThrow(
      "A Routine needs a title. Files to change stay inside the repository: ../other. A usage cap is 5% to 100%, in steps of 5.",
    );
  });
});

describe("a change to a Routine", () => {
  it.each<Partial<RoutineFields>>([
    { plan: "Another." },
    { filesToChange: ["package.json"] },
    { definitionOfDone: ["Another."] },
    { pipelineId: "quick" },
  ])("leaves it Not confirmed and Off when %o changes", (change) => {
    expect(changedRoutine(anOnRoutine(), change, byUser)).toMatchObject({
      confirmation: undefined,
      onSince: undefined,
      confirmablePartsSavedAt: LATER,
      scheduleSavedAt: MADE,
    });
  });

  it("keeps the confirmation when something else changes", () => {
    const changed = changedRoutine(anOnRoutine(), { priority: "high" }, byUser);

    expect(changed).toMatchObject({ priority: "high", onSince: MADE, confirmation: { by: ANN } });
  });

  it("is the same Routine when nothing changes, by an Agent too", () => {
    const routine = anOnRoutine();

    expect(changedRoutine(routine, { plan: " Update them. " }, { byAgent: true, now: LATER })).toBe(
      routine,
    );
  });

  it("leaves it Not confirmed and Off when an Agent changes anything", () => {
    const changed = changedRoutine(
      anOnRoutine(),
      { priority: "high" },
      { byAgent: true, now: LATER },
    );

    expect(changed).toMatchObject({ confirmation: undefined, onSince: undefined });
  });

  it("counts a changed schedule from its save", () => {
    const schedule = { ...NEW_ROUTINE_FIELDS.schedule, time: "07:00" };

    expect(changedRoutine(anOnRoutine(), { schedule }, byUser).scheduleSavedAt).toBe(LATER);
  });
});

describe("confirming and switching", () => {
  it("refuses a confirmation of parts saved again since they were read", () => {
    const changed = changedRoutine(aRoutine(), { plan: "Another." }, byUser);

    expect(() => confirmedRoutine(changed, { by: ANN, at: LATER }, MADE)).toThrow(RoutineRefused);
  });

  it("names what is missing, and refuses confirming or switching on until it is written", () => {
    const empty = aRoutine({ plan: "", definitionOfDone: [" "] });

    expect(switchOnProblems(empty)).toEqual([
      "It has no Plan: write one first.",
      "It has no Definition of Done: write one first.",
    ]);
    expect(() => confirmedRoutine(empty, { by: ANN, at: MADE }, MADE)).toThrow(RoutineRefused);
    expect(() => switchedOn(empty, MADE)).toThrow(RoutineRefused);
  });

  it("can't be switched on until it is confirmed", () => {
    expect(() => switchedOn(aRoutine(), MADE)).toThrow("aren't confirmed");
    expect(anOnRoutine().onSince).toBe(MADE);
  });

  it("stays confirmed when switched Off", () => {
    expect(switchedOff(anOnRoutine())).toMatchObject({
      onSince: undefined,
      confirmation: { by: ANN },
    });
  });
});
