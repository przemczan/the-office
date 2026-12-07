import type { FlowStage } from "./flow.js";
import type { PublishResult } from "./publish-result.js";
import {
  isConditionGroup,
  testsOf,
  type ConditionGroup,
  type ConditionTest,
  type Route,
} from "./route.js";
import { isPublishStage } from "./stage.js";

/**
 * Whether `route` out of the Stage `stageKey` takes the Publish result `result` (spec §2.3.4,
 * "Publish's results"): its condition tests that the Stage itself ended with it.
 */
export function takesPublishResult(
  route: Route,
  stageKey: string,
  result: Exclude<PublishResult, "failed">,
): boolean {
  if (!route.condition) return false;
  return testsOf(route.condition).some(
    ({ test }) =>
      test.kind === "stage" &&
      (test.stage === null || test.stage === stageKey) &&
      test.is === result,
  );
}

/**
 * Whether `route` out of the Stage `stage` is a Publish Stage's Conflict route: one it follows only
 * when it ended Conflict. A route that also takes another result, "Conflict or Failed", is followed
 * without a conflict too, so it isn't one.
 */
export function isConflictRoute(route: Route, stage: FlowStage): boolean {
  return (
    isPublishStage(stage) &&
    route.condition !== null &&
    holdsOnlyOnConflict(route.condition, stage.key)
  );
}

function holdsOnlyOnConflict(group: ConditionGroup, stageKey: string): boolean {
  const onlyOnConflict = (item: ConditionTest | ConditionGroup): boolean =>
    isConditionGroup(item)
      ? holdsOnlyOnConflict(item, stageKey)
      : item.kind === "stage" &&
        (item.stage === null || item.stage === stageKey) &&
        item.is === "conflict";
  return group.combine === "all"
    ? group.tests.some(onlyOnConflict)
    : group.tests.length > 0 && group.tests.every(onlyOnConflict);
}

/**
 * The keys of the Stages of the conflict chain (spec §2.3.4, "Conflicts in the flow"): those a
 * Publish Stage's Conflict route leads to, and the Stages after them, until a Publish Stage, that
 * the walk can't reach from the Pipeline's first Stage without passing a Conflict route. Such a
 * Stage runs only after a conflict. The first Stage is never one, whatever routes lead back into it
 * (spec §2.3.2, "The Pipeline's order").
 */
export function conflictOnlyStages(flow: readonly FlowStage[]): ReadonlySet<string> {
  const [first] = flow;
  if (!first) return new Set();
  const byKey = new Map(flow.map((stage) => [stage.key, stage]));
  const conflictTargets = flow.flatMap((stage) =>
    stage.routes.flatMap((route) =>
      isConflictRoute(route, stage) && route.to !== null ? [route.to] : [],
    ),
  );
  const afterConflict = reached(byKey, conflictTargets, (_route, from) => !isPublishStage(from));
  const withoutConflict = reached(
    byKey,
    [first.key],
    (route, from) => !isConflictRoute(route, from),
  );
  return new Set(
    [...afterConflict].filter(
      (key) => !isPublishStage(byKey.get(key)) && !withoutConflict.has(key),
    ),
  );
}

/** The keys a path of routes `follows` keeps reaches from `from`, those Stages included. */
function reached(
  byKey: ReadonlyMap<string, FlowStage>,
  from: readonly string[],
  follows: (route: Route, from: FlowStage) => boolean,
): ReadonlySet<string> {
  const found = new Set(from.filter((key) => byKey.has(key)));
  const toVisit = [...found];
  for (let key = toVisit.pop(); key !== undefined; key = toVisit.pop()) {
    const stage = byKey.get(key);
    if (!stage) continue;
    for (const route of stage.routes) {
      if (route.to === null || found.has(route.to) || !follows(route, stage)) continue;
      found.add(route.to);
      toVisit.push(route.to);
    }
  }
  return found;
}
