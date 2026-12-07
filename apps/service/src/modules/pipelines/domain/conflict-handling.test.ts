import { describe, expect, it } from "vitest";
import { conflictOnlyStages } from "./conflict-handling.js";
import { asFlow } from "./flow.js";
import { plainRoute, type ConditionGroup, type ConditionTest, type Route } from "./route.js";
import type { Stage } from "./stage.js";

const endedConflict: ConditionTest = { kind: "stage", stage: null, is: "conflict" };
const endedFailed: ConditionTest = { kind: "stage", stage: null, is: "failed" };

function script(key: string, ...routes: Route[]): Stage {
  return { kind: "script", key, name: key, optional: false, command: "test", routes };
}

function publish(...routes: Route[]): Stage {
  return { kind: "publish", key: "publish", name: "Publish", optional: false, routes };
}

function when(to: string, condition: ConditionGroup): Route {
  return { to, condition, limit: 3 };
}

/** Check, then Publish, whose route by `condition` goes to Fix, which goes back to Publish. */
const fixAfterPublish = (condition: ConditionGroup) =>
  asFlow([
    script("check", plainRoute("publish")),
    publish(when("fix", condition), plainRoute(null)),
    script("fix", plainRoute("publish")),
  ]);

describe("conflictOnlyStages", () => {
  it("holds the Stages only a Conflict route leads to", () => {
    const flow = fixAfterPublish({ combine: "all", tests: [endedConflict] });

    expect(conflictOnlyStages(flow)).toEqual(new Set(["fix"]));
  });

  it("counts a route that also takes Failed as no Conflict route, as it is followed without a conflict", () => {
    const conflictOrFailed: ConditionGroup = {
      combine: "any",
      tests: [endedConflict, endedFailed],
    };

    expect(conflictOnlyStages(fixAfterPublish(conflictOrFailed))).toEqual(new Set());
  });

  it("counts a route that takes Conflict among other tests that must all hold as a Conflict route", () => {
    const unmet: ConditionTest = { kind: "definitionOfDone", is: "some-not-met" };
    const conflictWhileUnmet: ConditionGroup = { combine: "all", tests: [unmet, endedConflict] };

    expect(conflictOnlyStages(fixAfterPublish(conflictWhileUnmet))).toEqual(new Set(["fix"]));
  });

  it("never holds the Pipeline's first Stage, whatever routes lead back into it", () => {
    const flow = asFlow([
      script("review", plainRoute("tests")),
      script("tests", plainRoute("publish")),
      publish(when("review", { combine: "all", tests: [endedConflict] }), plainRoute(null)),
    ]);

    expect(conflictOnlyStages(flow)).toEqual(new Set());
  });
});
