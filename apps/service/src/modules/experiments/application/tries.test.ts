import { describe, expect, it, vi } from "vitest";
import { Schedule } from "../../../platform/schedule/schedule.js";
import type { ManualSchedule } from "../../../platform/schedule/schedule.fixtures.js";
import { experimentsApp } from "../experiments-app.fixtures.js";
import { ExperimentPeopleStandIn } from "../experiments.fixtures.js";
import { TryRepository } from "../ports/try-repository.js";
import { RunningExperiments } from "./running-experiments.js";

const office = experimentsApp();
const {
  checkouts,
  agents,
  alarm,
  room,
  usageCaps,
  send,
  ready,
  called,
  experimentNow,
  alarmHolds,
} = office;
const { startedTrying, ended, triesNow } = office;

const WORDS = { change: "Cache it", reason: "Less is read." };
const clock = () => office.app.get<ManualSchedule>(Schedule);
const settled = () => office.app.get(RunningExperiments).settled();

/** A promise a turn waits on until the test lets it go on. */
function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
}

async function finishTry(): Promise<{ tokens: number }> {
  expect((await called("finish_try", WORDS, "session-tries")).isError).toBe(false);
  return { tokens: 1000 };
}

/** A started Experiment whose start scores 10, its turns as `agents.onTurn` says. */
async function trying(fields: object = {}): Promise<string> {
  const { id } = await ready(fields);
  office.triesOf = id;
  expect((await send("POST", `/experiments/${id}/start`)).status).toBe(200);
  return id;
}

function capPassed(until: Date) {
  const words = "Usage cap (50% of the 5-hour window)";
  return { kind: "cap", words, until, nextReset: until } as const;
}

/** One whose cap is passed in its first turn; its next one finishes the try. */
async function heldByItsCap(until: Date): Promise<string> {
  let turns = 0;
  agents.onTurn = async () => {
    turns += 1;
    if (turns > 1) return finishTry();
    usageCaps.hold = capPassed(until);
    return undefined;
  };
  const id = await trying({ tries: 1 });
  await vi.waitFor(async () => expect((await experimentNow(id)).state).toBe("held"));
  await settled();
  return id;
}

async function stop(id: string, way: "after-try" | "now"): Promise<void> {
  expect((await send("POST", `/experiments/${id}/stop`, { way })).status).toBe(200);
}

describe("the tries", () => {
  it("keeps what improves the score, undoes the rest, and ends with its budget", async () => {
    // The start twice, try 1, the best again before it is kept, then try 2 and try 3.
    checkouts.outputs.set("run test", [
      "score: 10",
      "score: 10",
      "score: 8",
      "score: 10",
      "score: 9",
    ]);
    checkouts.changed.set("try-3", ["package-lock.json"]);
    const id = await startedTrying({ tries: 3 });
    expect(await ended(id)).toMatchObject({
      result: "better-found",
      endReason: "its budget in tries is spent",
      tokensSpent: 3000,
    });
    const tries = await triesNow(id);
    expect(tries.map(({ result, parent }) => [result, parent])).toEqual([
      ["kept", "c0ffee"],
      ["undone", "try-1"],
      ["undone", "try-1"],
    ]);
    expect(tries[0]).toMatchObject({ change: "Change 1", reason: "It should help." });
    expect(tries[2]?.why).toBe("It changed package-lock.json, which may not change.");
    expect(checkouts.removed).toContain(id);
  });

  it("goes back to nothing better once the Agent has no idea left", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    agents.onTurn = async () => {
      await called("end_tries", { why: "All was tried." }, "session-tries");
      return undefined;
    };
    const id = await trying();
    expect(await ended(id)).toMatchObject({
      result: "nothing-better",
      endReason: "the Agent had no idea left",
      endWords: "All was tried.",
    });
    expect(await triesNow(id)).toEqual([]);
  });

  it("is removed by users alone once it made a try", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    const id = await startedTrying({ tries: 1 });
    await ended(id);
    expect((await called("remove_experiment", { experimentId: id })).isError).toBe(true);
    expect((await send("DELETE", `/experiments/${id}`)).status).toBe(204);
    expect(agents.removedThreads).toContain(id);
  });

  it("sends a try with nothing changed back once, then undoes it", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    checkouts.unchanged = true;
    const answers: string[] = [];
    agents.onTurn = async () => {
      for (let call = 0; call < 2; call += 1) {
        answers.push((await called("finish_try", WORDS, "session-tries")).text);
      }
      return undefined;
    };
    const id = await trying({ tries: 1 });
    await ended(id);
    expect(answers[0]).toContain("Make the change, then call finish_try again");
    expect(answers[1]).toContain("the try is undone");
    expect(await triesNow(id)).toMatchObject([
      { result: "undone", why: "Changed nothing.", sentBack: true, commit: null },
    ]);
    expect(checkouts.ran).toEqual(["npm ci", "run test", "run test"]);
  });

  it("scores the best beside later tries once a steady score turns out varying", async () => {
    // The start twice, try 1, the best again with another value, then the best and try 2.
    checkouts.outputs.set("run test", ["score: 10", "score: 10", "score: 8", "score: 11"]);
    const id = await startedTrying({ tries: 2 });
    expect(await ended(id)).toMatchObject({ varying: true });
    const tries = await triesNow(id);
    expect(tries.map(({ result, best }) => [result, best?.value])).toEqual([
      ["kept", 11],
      ["undone", 11],
    ]);
  });

  it("fails when the best, scored again, has no score either", async () => {
    checkouts.outputs.set("run test", ["score: 10", "score: 10", "score: 8", "nothing"]);
    const id = await startedTrying({});
    expect(await ended(id)).toMatchObject({
      result: "failed",
      endReason: "the best version, scored again, has no score either",
    });
    expect(await triesNow(id)).toMatchObject([{ state: "not-finished", result: null }]);
  });

  it("fails after three failed turns in a row", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    agents.onTurn = () => Promise.resolve({ problem: "Overloaded." });
    const id = await trying();
    expect(await ended(id)).toMatchObject({
      result: "failed",
      endReason: "its engine failed 3 turns in a row: Overloaded.",
    });
    expect(agents.opened).toHaveLength(3);
  });

  it("opens a session that couldn't be opened with the same words again", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    agents.cannotOpen = 2;
    agents.onTurn = finishTry;
    await ended(await trying({ tries: 1 }));
    const works = agents.opened.map(({ work }) => work);
    expect(works).toHaveLength(3);
    expect(works[0]).toContain("Make try 1");
    expect(new Set(works).size).toBe(1);
  });

  it("fails rather than going round for ever when no session replaces one past the Hard limit", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    agents.stuckAtHardLimit = true;
    agents.onTurn = () => Promise.resolve(undefined);
    expect(await ended(await trying())).toMatchObject({
      result: "failed",
      endReason: "its engine failed 3 turns in a row: The engine didn't start.",
    });
  });

  it("is held during a try while nobody fills its Role, and goes on with that try", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    const id = await startedTrying({ tries: 1 }, 0);
    await vi.waitFor(() => expect(agents.opened).toHaveLength(1));
    await alarmHolds(id);
    ExperimentPeopleStandIn.nobody = true;
    alarm.giveAllClear();
    await vi.waitFor(async () =>
      expect((await experimentNow(id)).heldBy).toBe("Nobody fills the Role that makes its tries"),
    );
    ExperimentPeopleStandIn.nobody = false;
    agents.onTurn = finishTry;
    await clock().advanceBy(60_000);
    await ended(id);
    expect(await triesNow(id)).toMatchObject([{ number: 1, state: "finished" }]);
  });

  it("undoes a try with no change in 60 minutes", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    const id = await trying({ tries: 1 });
    await vi.waitFor(() => expect(agents.opened).toHaveLength(1));
    await clock().advanceBy(60 * 60_000);
    await ended(id);
    expect(await triesNow(id)).toMatchObject([
      { result: "undone", why: "No change in 60 minutes." },
    ]);
  });

  it("finishes and scores the running try once its budget in tokens is spent", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    let turns = 0;
    agents.onTurn = async () => {
      turns += 1;
      if (turns === 1) return { tokens: 60_000 };
      await finishTry();
      return undefined;
    };
    const id = await trying({ tokens: 50_000 });
    expect(await ended(id)).toMatchObject({
      endReason: "its budget in tokens is spent",
      tokensSpent: 60_000,
    });
    expect(agents.sent).toHaveLength(1);
    expect(await triesNow(id)).toMatchObject([{ state: "finished", result: "undone" }]);
  });

  it("finishes the running try before it stops after it", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    const held = gate();
    agents.onTurn = async () => {
      await held.opened;
      return finishTry();
    };
    const id = await trying();
    await vi.waitFor(() => expect(agents.opened).toHaveLength(1));
    await stop(id, "after-try");
    expect(await experimentNow(id)).toMatchObject({
      state: "running",
      progress: { stopAfterTry: true, running: { number: 1, state: "making" }, end: null },
    });
    held.open();
    expect(await ended(id)).toMatchObject({
      result: "nothing-better",
      endReason: "it was stopped after its last try",
    });
    expect(await triesNow(id)).toMatchObject([{ state: "finished", result: "undone" }]);
  });

  it("stops at once, its running try not finished and not counted", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    const id = await startedTrying({}, 1);
    await vi.waitFor(() => expect(agents.opened).toHaveLength(2));
    await stop(id, "now");
    expect(await experimentNow(id)).toMatchObject({
      state: "ended",
      progress: { finished: [{ number: 1 }], running: null, end: { result: "stopped" } },
    });
    expect((await triesNow(id)).map(({ state }) => state)).toEqual(["finished", "not-finished"]);
  });

  it("is held by the fire alarm during a try, and goes on with that try after the all clear", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    let turns = 0;
    agents.onTurn = async () => {
      turns += 1;
      return turns === 2 ? new Promise(() => undefined) : finishTry();
    };
    const id = await trying({ tries: 2 });
    await vi.waitFor(() => expect(turns).toBe(2));
    await alarmHolds(id);
    expect(await experimentNow(id)).toMatchObject({
      heldBy: "Held by the fire alarm",
      progress: { finished: [{ number: 1 }], running: { number: 2 } },
    });
    alarm.giveAllClear();
    await ended(id);
    expect((await triesNow(id)).map(({ number, state }) => [number, state])).toEqual([
      [1, "finished"],
      [2, "finished"],
    ]);
    expect(turns).toBe(3);
  });

  it("is held while a usage window is used up, and goes on by itself at its reset", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    const resetsAt = new Date(Date.now() + 3_600_000);
    let turns = 0;
    agents.onTurn = async () => {
      turns += 1;
      if (turns === 1) return { usedUpWindow: { window: "five-hour", resetsAt } };
      return finishTry();
    };
    const id = await trying({ tries: 1 });
    await vi.waitFor(async () => expect((await experimentNow(id)).state).toBe("held"));
    await settled();
    expect(await experimentNow(id)).toMatchObject({
      heldBy: "Usage window used up (5-hour window)",
      heldUntil: resetsAt.toISOString(),
      heldFor: null,
    });
    await clock().advanceTo(resetsAt);
    await ended(id);
    expect(await triesNow(id)).toMatchObject([{ number: 1, state: "finished" }]);
  });

  it("gives way as the Agent's turn ends, its try kept, and goes on by itself", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    const turn = gate();
    let turns = 0;
    agents.onTurn = async () => {
      turns += 1;
      if (turns > 1) return finishTry();
      await turn.opened;
      return undefined;
    };
    const id = await trying({ tries: 1 });
    await vi.waitFor(() => expect(turns).toBe(1));
    checkouts.freed.length = 0;
    room.takeFor("Fix the login");
    // Freed at once, for the Task that waits for it, while the Agent still finishes its turn.
    await vi.waitFor(() => expect(checkouts.freed).toContain(id));
    expect((await experimentNow(id)).state).toBe("running");
    checkouts.freed.length = 0;
    // A command of that turn may have started it again by the time another Task waits for it.
    room.takeFor("Faster quotes");
    await vi.waitFor(() => expect(checkouts.freed).toContain(id));
    turn.open();
    await vi.waitFor(async () =>
      expect(await experimentNow(id)).toMatchObject({
        state: "held",
        heldBy: "Gave way to Faster quotes",
        heldFor: "gave-way",
        heldUntil: null,
        gaveWay: 1,
      }),
    );
    await settled();
    room.takeFor(undefined);
    await ended(id);
    expect(await triesNow(id)).toMatchObject([{ number: 1, state: "finished" }]);
    expect((await experimentNow(id)).gaveWay).toBe(1);
  });

  it("stops a scoring at once to give way, and does it again without counting the try twice", async () => {
    checkouts.outputs.set("run test", ["score: 10", "score: 10", "score: 8"]);
    agents.onTurn = () => {
      checkouts.hangs = true;
      return finishTry();
    };
    const id = await trying({ tries: 1 });
    await vi.waitFor(() => expect(checkouts.ran).toHaveLength(4));
    room.takeFor("Fix the login");
    await vi.waitFor(async () => expect((await experimentNow(id)).state).toBe("held"));
    await settled();
    expect(await triesNow(id)).toMatchObject([{ number: 1, state: "scoring", commit: "try-1" }]);
    checkouts.hangs = false;
    // A scoring spends nothing on the engine, so its usage cap doesn't hold it.
    usageCaps.hold = capPassed(new Date(Date.now() + 3_600_000));
    room.takeFor(undefined);
    await ended(id);
    expect(await triesNow(id)).toHaveLength(1);
    expect(agents.opened).toHaveLength(1);
  });

  it("is held by its usage cap as the turn ends, and goes on once the use is under it", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    const resetsAt = new Date(Date.now() + 3_600_000);
    const id = await heldByItsCap(resetsAt);
    expect(await experimentNow(id)).toMatchObject({
      heldBy: "Usage cap (50% of the 5-hour window)",
      heldFor: "usage-cap",
      heldUntil: resetsAt.toISOString(),
      gaveWay: 0,
      progress: { running: { number: 1, state: "making" } },
    });
    expect((await called("read_experiment", { experimentId: id })).text).toContain(
      `Usage cap (50% of the 5-hour window), goes on ${resetsAt.toISOString()}`,
    );
    usageCaps.holdAll(undefined);
    await ended(id);
    expect(await triesNow(id)).toMatchObject([{ number: 1, state: "finished" }]);
  });

  it("scores no start while its usage cap holds it, and does once the use is under it", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    agents.onTurn = finishTry;
    usageCaps.hold = capPassed(new Date(Date.now() + 3_600_000));
    const id = await trying({ tries: 1 });
    await settled();
    expect(await experimentNow(id)).toMatchObject({ state: "held", heldFor: "usage-cap" });
    expect(checkouts.ran).toEqual([]);
    usageCaps.holdAll(undefined);
    await ended(id);
    expect(await triesNow(id)).toMatchObject([{ number: 1, state: "finished" }]);
  });

  it("goes on past its usage cap once a user lets it, until the next reset", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    const id = await heldByItsCap(new Date(Date.now() + 3_600_000));
    expect((await send("POST", `/experiments/${id}/past-usage-cap`)).status).toBe(200);
    await ended(id);
    expect(await triesNow(id)).toMatchObject([{ number: 1, state: "finished" }]);
    expect((await send("POST", `/experiments/${id}/past-usage-cap`)).status).toBe(422);
  });

  it("doesn't hold up one started later while its own cap holds it", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    const first = await heldByItsCap(new Date(Date.now() + 3_600_000));
    // The one behind it runs on another engine, which no cap holds.
    usageCaps.heldEngine = "claude-max";
    const second = await trying({ tries: 1, engineId: "claude-api", tokens: 100_000 });
    await ended(second);
    await settled();
    expect((await experimentNow(first)).heldFor).toBe("usage-cap");
  });

  it("undoes a try at the third restart during it, and begins the next", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    const id = await startedTrying({}, 0);
    await vi.waitFor(async () => expect(await triesNow(id)).toHaveLength(1));
    await vi.waitFor(() => expect(agents.opened).toHaveLength(1));
    // Its turn never ends, so the record is as a restart finds it.
    await office.app.get(TryRepository).save(id, 1, { restarts: 2 });
    await office.app.get(RunningExperiments).takeUp();
    expect((await triesNow(id))[0]).toMatchObject({
      result: "undone",
      why: "The Office restarted three times during it.",
    });
  });
});
