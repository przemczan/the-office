import { describe, expect, it } from "vitest";
import {
  changedFieldsOf,
  losesConfirmation,
  NEW_ROUTINE_DRAFT,
  routineDraftOf,
  routineFieldsOf,
  scheduleOf,
} from "./routine-draft.ts";
import { aRoutine, NOT_CONFIRMED } from "./routines.fixtures.ts";

describe("a Routine's draft", () => {
  it("saves a Routine it changed nothing of as it was", () => {
    const routine = aRoutine({
      schedule: { kind: "day-of-the-month", day: "last", everyMonths: 3, time: "22:30" },
    });

    const read = routineFieldsOf(routineDraftOf(routine), routine.pipelineId);

    expect(routine).toMatchObject("fields" in read ? read.fields : read);
  });

  it("sends only the fields that changed, so another's change of the rest stays", () => {
    const routine = aRoutine();
    const opened = routineDraftOf(routine);
    const changesOf = (fields: Partial<typeof opened>) => {
      const read = routineFieldsOf({ ...opened, ...fields }, routine.pipelineId);
      return "fields" in read ? changedFieldsOf(opened, read.fields) : read;
    };

    expect(changesOf({})).toEqual({});
    expect(changesOf({ title: "Another", time: "07:00" })).toEqual({
      title: "Another",
      schedule: { ...routine.schedule, time: "07:00" },
    });
  });

  it("names what it needs before it can be saved", () => {
    const draft = {
      ...NEW_ROUTINE_DRAFT,
      weekly: { ...NEW_ROUTINE_DRAFT.weekly, weekdays: [] },
      time: "",
    };

    expect(routineFieldsOf(draft, undefined)).toEqual({
      problems: [
        "Choose a Pipeline.",
        "Choose at least one day of the week.",
        "Set the time of day.",
      ],
    });
  });

  it("keeps each form of the schedule while the other is chosen", () => {
    const monthly = { ...routineDraftOf(aRoutine()), scheduleKind: "day-of-the-month" as const };

    expect(scheduleOf(monthly)).toEqual({
      kind: "day-of-the-month",
      day: 1,
      everyMonths: 1,
      time: "06:00",
    });
    expect(scheduleOf({ ...monthly, scheduleKind: "days-of-the-week" })).toEqual(
      aRoutine().schedule,
    );
  });
});

describe("a change that takes the confirmation back", () => {
  const routine = aRoutine();
  const draft = routineDraftOf(routine);

  it.each([
    { plan: "Another." },
    { filesToChange: [] },
    { definitionOfDone: "Another." },
    { pipelineId: "full" },
  ])("is one of what Confirm covers: %o", (fields) => {
    expect(losesConfirmation(routine, { ...draft, ...fields })).toBe(true);
  });

  it("is none of the rest, nor white space alone, nor on one that isn't confirmed", () => {
    const { plan, definitionOfDone } = draft;
    const spaced = { ...draft, plan: `${plan}\n`, definitionOfDone: `${definitionOfDone}\n\n` };

    expect(losesConfirmation(routine, { ...spaced, title: "New", time: "07:00" })).toBe(false);
    expect(
      losesConfirmation(NOT_CONFIRMED, { ...routineDraftOf(NOT_CONFIRMED), plan: "Another." }),
    ).toBe(false);
  });
});
