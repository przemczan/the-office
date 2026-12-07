import type { ConditionGroup, ConditionTest, Route, Stage } from "@the-office/contracts";
import { isGroup } from "./condition-edits.ts";

/**
 * The keys of the conflict chain's Stages (spec §2.3.4, "Conflicts in the flow"), as the service's
 * `conflictOnlyStages` reads them: those a Publish Stage's Conflict route leads to, and the Stages
 * after them until a Publish Stage, that the walk can't reach from the Pipeline's first Stage
 * without passing a Conflict route. Such a Stage runs only after a conflict. `ordered` is in the
 * Pipeline's order; its first Stage, where the walk starts, is never one.
 */
export function conflictOnlyStages(ordered: readonly Stage[]): ReadonlySet<string> {
  const [first] = ordered;
  if (!first) return new Set();
  const byKey = new Map(ordered.map((stage) => [stage.key, stage]));
  const conflictTargets = ordered.flatMap((stage) =>
    routesOf(stage).flatMap((route) =>
      isConflictRoute(stage, route) && route.to !== null ? [route.to] : [],
    ),
  );
  const afterConflict = reached(byKey, conflictTargets, (_route, from) => from.kind !== "publish");
  const withoutConflict = reached(
    byKey,
    [first.key],
    (route, from) => !isConflictRoute(from, route),
  );
  return new Set(
    [...afterConflict].filter(
      (key) => byKey.get(key)?.kind !== "publish" && !withoutConflict.has(key),
    ),
  );
}

/**
 * Whether `route` is a Publish Stage's Conflict route: one it follows only when it ended Conflict,
 * so not one that also takes another result, "Conflict or Failed".
 */
function isConflictRoute(stage: Stage, route: Route): boolean {
  return (
    stage.kind === "publish" &&
    route.condition !== null &&
    holdsOnlyOnConflict(route.condition, stage.key)
  );
}

function holdsOnlyOnConflict(group: ConditionGroup, stageKey: string): boolean {
  const onlyOnConflict = (item: ConditionTest | ConditionGroup): boolean =>
    isGroup(item)
      ? holdsOnlyOnConflict(item, stageKey)
      : item.kind === "stage" &&
        (item.stage === null || item.stage === stageKey) &&
        item.is === "conflict";
  return group.combine === "all"
    ? group.tests.some(onlyOnConflict)
    : group.tests.length > 0 && group.tests.every(onlyOnConflict);
}

function routesOf(stage: Stage): readonly Route[] {
  return stage.routes ?? [];
}

/** The keys a path of routes `follows` keeps reaches from `from`, those Stages included. */
function reached(
  byKey: ReadonlyMap<string, Stage>,
  from: readonly string[],
  follows: (route: Route, from: Stage) => boolean,
): ReadonlySet<string> {
  const found = new Set(from.filter((key) => byKey.has(key)));
  const toVisit = [...found];
  for (let key = toVisit.pop(); key !== undefined; key = toVisit.pop()) {
    const stage = byKey.get(key);
    if (!stage) continue;
    for (const route of routesOf(stage)) {
      if (route.to === null || found.has(route.to) || !follows(route, stage)) continue;
      found.add(route.to);
      toVisit.push(route.to);
    }
  }
  return found;
}
