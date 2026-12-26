import { describe, expect, it } from "vitest";
import { ENDED_CONFLICT } from "./publish-stages.js";
import { ENDED_FAILED, plainRoute, type Route } from "./route.js";
import type { Stage } from "./stage.js";
import { READY_TO_PUBLISH_KEY } from "./ready-to-publish-gate.js";
import { isWaitBeforePublishing, withWaitBeforePublishing } from "./wait-before-publishing.js";

const failedTo = (to: string): Route => ({ to, condition: ENDED_FAILED, limit: 3 });

const base = (key: string, routes: Route[]) => ({ key, name: key, optional: false, routes });
const agent = (key: string, ...routes: Route[]): Stage => ({
  ...base(key, routes),
  kind: "agent",
  role: "developer",
  brief: "",
  session: "fresh",
  budget: 1_000,
});
const script = (key: string, ...routes: Route[]): Stage => ({
  ...base(key, routes),
  kind: "script",
  command: "test",
});
const gate = (key: string, ...routes: Route[]): Stage => ({ ...base(key, routes), kind: "gate" });
const publish = (key: string, ...routes: Route[]): Stage => ({
  ...base(key, routes),
  kind: "publish",
});

const keysOf = (stages: readonly Stage[]) => stages.map(({ key }) => key);
const targetsOf = (stages: readonly Stage[], key: string) =>
  stages.find((stage) => stage.key === key)?.routes?.map(({ to }) => to);

describe("The wait before publishing", () => {
  it("stands before the Publish Stage, whichever Stage leads there", () => {
    const flow = withWaitBeforePublishing([
      agent("implement", plainRoute("tests")),
      script("tests", failedTo("implement"), plainRoute("publish")),
      publish("publish", failedTo("implement"), plainRoute(null)),
    ]);

    expect(keysOf(flow)).toEqual(["implement", "tests", READY_TO_PUBLISH_KEY, "publish"]);
    expect(targetsOf(flow, "tests")).toEqual(["implement", READY_TO_PUBLISH_KEY]);
    expect(targetsOf(flow, READY_TO_PUBLISH_KEY)).toEqual(["publish"]);
  });

  it("changes nothing when it is put in twice", () => {
    const once = withWaitBeforePublishing([
      agent("implement", plainRoute("publish")),
      publish("publish", plainRoute(null)),
    ]);

    expect(withWaitBeforePublishing(once)).toEqual(once);
  });

  it("is the Pipeline's own Gate where that is the check just before Publish", () => {
    const flow = withWaitBeforePublishing([
      agent("implement", plainRoute("review")),
      gate("review", plainRoute("tests")),
      script("tests", failedTo("implement"), plainRoute("publish")),
      publish("publish", plainRoute(null)),
    ]);

    expect(keysOf(flow)).toEqual(["implement", "review", "tests", "publish"]);
  });

  it("stands on a path that goes round the Pipeline's own Gate", () => {
    const flow = withWaitBeforePublishing([
      agent("implement", failedTo("publish"), plainRoute("review")),
      gate("review", plainRoute("publish")),
      publish("publish", plainRoute(null)),
    ]);

    expect(targetsOf(flow, "implement")).toEqual([READY_TO_PUBLISH_KEY, "review"]);
    expect(targetsOf(flow, "review")).toEqual(["publish"]);
    expect(isWaitBeforePublishing(flow, READY_TO_PUBLISH_KEY)).toBe(true);
    expect(isWaitBeforePublishing(flow, "review")).toBe(true);
  });

  it("stays a wait when a Stage put after it leads to the same Publish", () => {
    const [implement, wait, last] = withWaitBeforePublishing([
      agent("implement", plainRoute("publish")),
      publish("publish", plainRoute(null)),
    ]);
    if (!implement || !wait || !last) throw new Error("The flow has three Stages.");
    const flow = withWaitBeforePublishing([
      implement,
      { ...wait, routes: [failedTo("polish"), plainRoute("publish")] },
      agent("polish", plainRoute("publish")),
      last,
    ]);

    expect(targetsOf(flow, "polish")).toEqual([`${READY_TO_PUBLISH_KEY}-2`]);
    expect(isWaitBeforePublishing(flow, READY_TO_PUBLISH_KEY)).toBe(true);
    expect(isWaitBeforePublishing(flow, `${READY_TO_PUBLISH_KEY}-2`)).toBe(true);
  });

  it("gives each wait a name no other Stage has", () => {
    const flow = withWaitBeforePublishing([
      agent("draft", plainRoute("first")),
      publish("first", plainRoute("polish")),
      agent("polish", plainRoute("second")),
      publish("second", plainRoute(null)),
    ]);

    expect(flow.map(({ name }) => name)).toEqual([
      "draft",
      "Ready to publish",
      "first",
      "polish",
      "Ready to publish 2",
      "second",
    ]);
  });

  it("doesn't stand between conflict handling and the Publish Stage it comes back to", () => {
    const flow = withWaitBeforePublishing([
      agent("implement", plainRoute("publish")),
      agent("resolve", plainRoute("publish")),
      publish("publish", { to: "resolve", condition: ENDED_CONFLICT, limit: 3 }, plainRoute(null)),
    ]);

    expect(targetsOf(flow, "implement")).toEqual([READY_TO_PUBLISH_KEY]);
    expect(targetsOf(flow, "resolve")).toEqual(["publish"]);
  });

  it("stands first when the Pipeline starts with Publish", () => {
    const flow = withWaitBeforePublishing([publish("publish", plainRoute(null))]);

    expect(keysOf(flow)).toEqual([READY_TO_PUBLISH_KEY, "publish"]);
  });

  it("isn't put in a Pipeline that publishes nothing", () => {
    const flow = withWaitBeforePublishing([agent("review", plainRoute(null))]);

    expect(keysOf(flow)).toEqual(["review"]);
  });
});
