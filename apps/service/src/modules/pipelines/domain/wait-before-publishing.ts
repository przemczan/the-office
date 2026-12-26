import { conflictOnlyStages } from "./conflict-handling.js";
import { asFlow, type FlowStage } from "./flow.js";
import { gateChecksDefinitionOfDone } from "./pipeline-walk.js";
import {
  isReadyToPublishGate,
  READY_TO_PUBLISH_KEY,
  READY_TO_PUBLISH_NAME,
} from "./ready-to-publish-gate.js";
import { plainRoute } from "./route.js";
import { isPublishStage, type Gate, type Stage } from "./stage.js";
import type { StageOutcome, StageRun } from "./stage-run.js";

/** How a wait's run ends with nothing for the user to let through: at once, and the walk goes on. */
export const NOTHING_TO_LET_THROUGH: StageOutcome = {
  status: "done",
  summary: "Nothing new to publish, so it didn't wait for the user.",
  skipped: true,
};

export const ONLY_THE_USER_PUBLISHES =
  "This Task's Routine waits for the user before publishing, so only the user lets it go on.";

/** What the walk reads of a Task to know whether it waits for the user before publishing. */
export interface TaskWithRoutine {
  readonly routineRun?: { readonly publishing: "waits-for-you" | "on-its-own" } | undefined;
}

export function waitsBeforePublishing({ routineRun }: TaskWithRoutine): boolean {
  return routineRun?.publishing === "waits-for-you";
}

/** Whether the Gate is where such a Task waits: The Office's own, or the Pipeline's in its place. */
export function isWaitBeforePublishing(flow: readonly FlowStage[], gateKey: string): boolean {
  const index = flow.findIndex(({ key }) => key === gateKey);
  const gate = flow[index];
  return (
    gate !== undefined && (isReadyToPublishGate(gate) || gateChecksDefinitionOfDone(flow, index))
  );
}

/**
 * Whether the branch, at `head`, holds an Agent's work the user hasn't let through at a wait: any
 * commit of an Agent Stage after the one they last let through, conflict handling's apart.
 */
export function holdsWorkNotLetThrough(
  flow: readonly FlowStage[],
  runs: readonly StageRun[],
  head: string,
): boolean {
  const index = runs.findLastIndex(({ gateAction }) => letThroughBy(gateAction) !== undefined);
  if (index < 0) return true;
  if (letThroughBy(runs[index]?.gateAction) === head) return false;
  const chain = conflictOnlyStages(flow);
  const agents = new Set(
    flow.filter(({ key, kind }) => kind === "agent" && !chain.has(key)).map(({ key }) => key),
  );
  return runs
    .slice(index + 1)
    .some(({ stageKey, changedFiles }) => agents.has(stageKey) && changedFiles?.length !== 0);
}

function letThroughBy(action: StageRun["gateAction"]): string | undefined {
  return action?.kind === "continue" ? action.commit : undefined;
}

/** Whether the walk could go from the Stage into a Publish Stage without coming to a wait. */
export function reachesPublishWithoutWaiting(flow: readonly FlowStage[], from: string): boolean {
  const byKey = new Map(flow.map((stage) => [stage.key, stage]));
  const visited = new Set<string>();
  const toVisit = [from];
  for (let key = toVisit.pop(); key !== undefined; key = toVisit.pop()) {
    const stage = byKey.get(key);
    if (!stage || visited.has(key) || isWaitBeforePublishing(flow, key)) continue;
    if (isPublishStage(stage)) return true;
    visited.add(key);
    toVisit.push(...stage.routes.flatMap(({ to }) => (to === null ? [] : [to])));
  }
  return false;
}

/**
 * `stages` with a Ready to publish Gate before each Publish Stage the walk could reach with work the
 * user hasn't let through (spec §2.20, "The wait before publishing"): from the Pipeline's first
 * Stage, or from an Agent Stage, without passing a Gate that is the check just before Publish. Such
 * a Gate of the Pipeline's own is the wait itself, so nothing is put after it, and conflict handling
 * comes back to its Publish without waiting again. Reading twice changes nothing.
 */
export function withWaitBeforePublishing(stages: readonly Stage[]): FlowStage[] {
  let flow = asFlow(stages);
  for (const { key } of flow.filter(isPublishStage)) flow = withWaitBefore(flow, key);
  return flow;
}

function withWaitBefore(flow: readonly FlowStage[], publishKey: string): FlowStage[] {
  const notLetThrough = stagesNotLetThrough(flow);
  const leadsToPublish = (stage: FlowStage): boolean =>
    notLetThrough.has(stage.key) &&
    !isPublishStage(stage) &&
    stage.routes.some(({ to }) => to === publishKey);
  const publishIsFirst = flow[0]?.key === publishKey;
  if (!publishIsFirst && !flow.some(leadsToPublish)) return [...flow];

  const publish = flow.find(({ key }) => key === publishKey);
  const gate: Gate = {
    kind: "gate",
    key: freeKey(flow),
    name: freeName(flow),
    optional: false,
    routes: [{ ...plainRoute(publishKey), ...(publish && { toName: publish.name }) }],
  };
  return asFlow(
    flow.flatMap((stage): Stage[] => {
      if (stage.key === publishKey) return [gate, stage];
      if (!leadsToPublish(stage)) return [stage];
      const routes = stage.routes.map((route) =>
        route.to === publishKey ? { ...route, to: gate.key, toName: gate.name } : route,
      );
      return [{ ...stage, routes }];
    }),
  );
}

/** The Stages the walk can stand at with work no Gate just before a Publish has let through. */
function stagesNotLetThrough(flow: readonly FlowStage[]): ReadonlySet<string> {
  const byKey = new Map(flow.map((stage) => [stage.key, stage]));
  const chain = conflictOnlyStages(flow);
  const waits = new Set(
    flow.filter(({ key }) => isWaitBeforePublishing(flow, key)).map(({ key }) => key),
  );
  const found = new Set<string>();
  const toVisit = flow
    .filter(({ key, kind }, index) => index === 0 || (kind === "agent" && !chain.has(key)))
    .map(({ key }) => key);
  for (let key = toVisit.pop(); key !== undefined; key = toVisit.pop()) {
    const stage = byKey.get(key);
    if (!stage || found.has(key) || waits.has(key) || chain.has(key)) continue;
    found.add(key);
    if (isPublishStage(stage)) continue;
    toVisit.push(...stage.routes.flatMap(({ to }) => (to === null ? [] : [to])));
  }
  return found;
}

function freeKey(flow: readonly FlowStage[]): string {
  const taken = new Set(flow.map(({ key }) => key));
  let key = READY_TO_PUBLISH_KEY;
  for (let count = 2; taken.has(key); count += 1) key = `${READY_TO_PUBLISH_KEY}-${count}`;
  return key;
}

/** No two Stages share a name, so a second wait, or one beside a Stage named as it, is numbered. */
function freeName(flow: readonly FlowStage[]): string {
  const taken = new Set(flow.map(({ name }) => name));
  let name = READY_TO_PUBLISH_NAME;
  for (let count = 2; taken.has(name); count += 1) name = `${READY_TO_PUBLISH_NAME} ${count}`;
  return name;
}
