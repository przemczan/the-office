import { SHELF_TOOL_MAKER_LACK_KEYS } from "@the-office/contracts/shelf-tool-access-list";
import { describe, expect, it } from "vitest";
import { TOOL_EVENT_KINDS } from "../../domain/tool-event.js";
import type { MakerLack, WaitReason } from "../../domain/version-review.js";
import {
  backgroundOf,
  reasonsOf,
  storedBackground,
  storedReasons,
} from "./previous-release-versions.js";

/** The closed lists of the release before's contract. */
const ITS_LACKS = ["web", "reach-home-network", "read-stats", "create-ideas", "create-tasks"];
const ITS_EVENTS = [
  "task.created",
  "task.state-changed",
  "task.done",
  "task.dropped",
  "initiative.state-changed",
  "idea.captured",
  "idea.shaped",
  "idea.dropped",
  "request.answered",
];

const lacking = (...lacks: MakerLack[]): WaitReason => ({ kind: "maker-lacks", lacks });
const lacksIn = (stored: ReturnType<typeof storedReasons>) =>
  stored.flatMap((reason) => (reason.kind === "maker-lacks" ? reason.lacks : []));

describe("a version as the release before reads it", () => {
  it.each<MakerLack>(["web", "secrets", ...SHELF_TOOL_MAKER_LACK_KEYS])(
    "waits for a lack it knows, for one of %s, which comes back whole",
    (lack) => {
      const reasons = [lacking(lack), { kind: "made-from-waiting", version: 2 } as const];
      const stored = storedReasons(reasons);
      expect(lacksIn(stored)).toHaveLength(1);
      expect(ITS_LACKS).toEqual(expect.arrayContaining(lacksIn(stored)));
      expect(reasonsOf(stored)).toEqual(reasons);
    },
  );

  it("keeps the lacks it knows beside those it doesn't, and its own changes", () => {
    const reasons = [lacking("create-tasks", "change-work", "secrets")];
    const stored = storedReasons(reasons);
    expect(lacksIn(stored)).toEqual(["create-tasks"]);
    expect(reasonsOf(stored)).toEqual(reasons);
    // Reviewed there, it has none, nor here.
    expect(reasonsOf([])).toEqual([]);
  });

  it("declares the events it knows alone, which come back whole and in order", () => {
    const events = TOOL_EVENT_KINDS.toReversed();
    const background = { file: "back.js", events, schedule: null };
    const stored = storedBackground(background);
    expect(stored?.events.toSorted()).toEqual(ITS_EVENTS.toSorted());
    expect(backgroundOf(stored)).toEqual(background);
    expect(backgroundOf({ file: "back.js", events: ["task.done"] })).toEqual({
      file: "back.js",
      events: ["task.done"],
      schedule: null,
    });
    expect(backgroundOf(undefined)).toBeNull();
  });
});
