import { Logger } from "@nestjs/common";
import type { ExperimentFinalCheckAnswer } from "@the-office/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { ManualSchedule } from "../../../platform/schedule/schedule.fixtures.js";
import { DomainEvent } from "../../../platform/events/domain-event.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { ExperimentCameOut } from "../domain/experiment-events.js";
import { experimentsApp, SECRET_COMMAND } from "../experiments-app.fixtures.js";
import { ExperimentRepository } from "../ports/experiment-repository.js";
import { FinalCheckRepository } from "../ports/final-check-repository.js";
import { ScoringRunRepository } from "../ports/scoring-run-repository.js";
import { OUTPUT_SWEEP, RunOutputs } from "./run-outputs.js";
import { RunningExperiments } from "./running-experiments.js";

const office = experimentsApp();
const { checkouts, finalCheckouts, agents, alarm, room, send, ready, called, experimentNow } =
  office;
const { finalCheck, saveFinalCheck, startEnded, ended } = office;

const running = () => office.app.get(RunningExperiments);

/** All The Office logged and published, which an Agent may read. */
let told: string[];

beforeEach(() => {
  told = [];
  for (const level of ["error", "warn", "log"] as const) {
    vi.spyOn(Logger.prototype, level).mockImplementation((...words: unknown[]) => {
      told.push(words.map((word) => (word instanceof Error ? word.stack : String(word))).join(" "));
    });
  }
  const bus = office.app.get(EventBus);
  const publish = bus.publish.bind(bus);
  vi.spyOn(bus, "publish").mockImplementation((event: DomainEvent) => {
    told.push(JSON.stringify(event));
    return publish(event);
  });
});

afterEach(() => vi.restoreAllMocks());

/** One with a final check, whose Agent finishes a try in each turn; its start isn't waited for. */
async function startedWithFinalCheck(fields: object): Promise<string> {
  const { id } = await ready(fields);
  await saveFinalCheck(id);
  office.triesOf = id;
  agents.onTurn = async () => {
    await called("finish_try", { change: "Cache it", reason: "Less." }, "session-tries");
    return { tokens: 10 };
  };
  expect((await send("POST", `/experiments/${id}/start`)).status).toBe(200);
  return id;
}

async function finalCheckOf(id: string): Promise<ExperimentFinalCheckAnswer> {
  const response = await send("GET", `/experiments/${id}/final-check`);
  return (await response.json()) as ExperimentFinalCheckAnswer;
}

function runAgain(id: string): Promise<Response> {
  return send("POST", `/experiments/${id}/final-check/run`);
}

async function expectHidden(id: string, ...hidden: string[]): Promise<void> {
  const answers = [
    (await called("read_experiment", { experimentId: id })).text,
    (await called("list_experiments", {})).text,
    JSON.stringify(await experimentNow(id)),
  ];
  const readable = [...answers, ...told].join("\n");
  for (const secret of [SECRET_COMMAND, "profit", office.root, ...hidden]) {
    expect(readable).not.toContain(secret);
  }
}

/** The start twice, then a try that is kept, the start beside it, and a second one kept. */
const TWO_KEPT = ["score: 10", "score: 10", "score: 8", "score: 10", "score: 6", "score: 8"];

describe("the final check", () => {
  it("runs on the start, then on the start again and the last kept tries, the last first", async () => {
    checkouts.outputs.set("run test", TWO_KEPT);
    checkouts.outputs.set(SECRET_COMMAND, [
      "profit: 501.125",
      "profit: 502.125",
      "profit: 477.125",
      "profit: 533.125",
    ]);
    const id = await startedWithFinalCheck({ tries: 2 });
    expect(await ended(id)).toMatchObject({ result: "better-found" });
    const { atStart, atEnd, canRun } = await finalCheckOf(id);
    expect(atStart).toMatchObject({ state: "done", score: { value: 501.125 } });
    expect(
      atEnd?.map(({ tryNumber, score, holdsUp }) => [tryNumber, score?.value, holdsUp]),
    ).toEqual([
      [null, 502.125, null],
      [2, 477.125, false],
      [1, 533.125, true],
    ]);
    expect(canRun).toBe(false);
    expect(finalCheckouts.opened.map(({ commit }) => commit)).toEqual([
      "c0ffee",
      "c0ffee",
      "try-2",
      "try-1",
    ]);
    expect(finalCheckouts.removed).toEqual(finalCheckouts.opened.map(({ id: run }) => run));
    const output = await send(
      "GET",
      `/experiments/${id}/final-check/runs/${atEnd?.[1]?.id}/output`,
    );
    expect(await output.json()).toEqual({ output: "profit: 477.125", removed: false });
    expect(await experimentNow(id)).toMatchObject({ state: "ended", finalCheckHasRun: true });
    // With decimals no time or id beside them can hold by chance.
    await expectHidden(id, "501.125", "502.125", "477.125", "533.125");
    expect((await runAgain(id)).status).toBe(422);

    const copy = (await (await send("POST", `/experiments/${id}/copy`)).json()) as { id: string };
    expect(await finalCheckOf(copy.id)).toMatchObject({
      finalCheck: { commandLine: SECRET_COMMAND },
      atStart: null,
      atEnd: null,
      isAskedFor: false,
    });
  });

  it("keeps the start from going through, saying only so outside of its own record", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    checkouts.outputs.set(SECRET_COMMAND, ["earned: 12345.125"]);
    const id = await startedWithFinalCheck({});
    const { state, start } = await startEnded(id);
    expect(state).toBe("draft");
    expect(start?.failure).toEqual({
      reason: "its final check didn't run through.",
      runId: null,
      labelNotFound: null,
    });
    expect((await finalCheckOf(id)).atStart).toMatchObject({
      state: "failed",
      failure: { commandLine: SECRET_COMMAND, labelNotFound: "profit" },
    });
    await running().settled();
    await expectHidden(id, "12345.125");
    const { text: toOthers } = await called("list_experiments", {}, "session-cto");
    expect(toOthers).toContain("its final check didn't run through");
    const { text: toTheTries } = await called("list_experiments", {}, "session-tries");
    expect(toTheTries).toContain("Couldn't start;");
    expect(toTheTries).not.toContain("final check");
  });

  it("logs nothing of a command that couldn't run", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    vi.spyOn(finalCheckouts, "placeOf").mockReturnValue({
      installed: () => Promise.resolve(),
      run: ({ commandLine }) => Promise.reject(new Error(`No shell for ${commandLine}`)),
    });
    const id = await startedWithFinalCheck({});
    expect((await startEnded(id)).state).toBe("draft");
    await running().settled();
    await expectHidden(id);
  });

  it("isn't run at the end with no try kept", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    checkouts.outputs.set(SECRET_COMMAND, ["profit: 501"]);
    const id = await startedWithFinalCheck({ tries: 1 });
    expect(await ended(id)).toMatchObject({ result: "nothing-better" });
    expect(await finalCheckOf(id)).toMatchObject({ atEnd: null, canRun: false });
    expect((await runAgain(id)).status).toBe(422);
  });

  it("gives way at once, runs again from its start, and keeps the result when it is stopped", async () => {
    checkouts.outputs.set("run test", TWO_KEPT);
    checkouts.outputs.set(SECRET_COMMAND, ["profit: 501"]);
    const place = vi.spyOn(finalCheckouts, "placeOf").mockImplementation(() => ({
      installed: () => Promise.resolve(),
      run: async ({ signal }) => {
        if (!signal.aborted) {
          await new Promise((resolve) => signal.addEventListener("abort", resolve));
        }
        return { outcome: "stopped", exitCode: undefined, output: "" };
      },
    }));
    place.mockReturnValueOnce(checkouts.placeOf());
    const id = await startedWithFinalCheck({ tries: 1 });
    await vi.waitFor(async () =>
      expect((await experimentNow(id)).progress).toMatchObject({ inFinalCheck: true, end: null }),
    );
    await vi.waitFor(() => expect(place).toHaveBeenCalledTimes(2));
    room.takeFor("Fix the login");
    await vi.waitFor(async () =>
      expect(await experimentNow(id)).toMatchObject({
        state: "held",
        heldBy: "Gave way to Fix the login",
      }),
    );
    expect((await finalCheckOf(id)).atEnd).toBeNull();
    room.takeFor(undefined);
    await vi.waitFor(() => expect(place).toHaveBeenCalledTimes(3));
    expect((await send("POST", `/experiments/${id}/stop`, { way: "now" })).status).toBe(200);
    expect(await experimentNow(id)).toMatchObject({
      state: "ended",
      progress: { end: { result: "better-found" } },
    });
    expect(await finalCheckOf(id)).toMatchObject({ atEnd: null, canRun: true });
    expect(told.some((each) => each.includes("bestScore"))).toBe(false);
  });

  it("is run again on an ended Experiment, corrected first, and can be stopped", async () => {
    checkouts.outputs.set("run test", TWO_KEPT);
    checkouts.outputs.set(SECRET_COMMAND, ["profit: 501", "profit: 502", "nothing"]);
    const id = await startedWithFinalCheck({ tries: 1 });
    await ended(id);
    expect(await finalCheckOf(id)).toMatchObject({
      canRun: true,
      atEnd: [{ state: "done" }, { state: "failed", holdsUp: null }],
    });

    const corrected = finalCheck({ commandLine: "node corrected.js" });
    expect((await send("PUT", `/experiments/${id}/final-check`, corrected)).status).toBe(200);
    alarm.on = true;
    expect((await runAgain(id)).status).toBe(422);
    alarm.on = false;

    checkouts.hangs = true;
    expect(await (await runAgain(id)).json()).toMatchObject({ isAskedFor: true, canRun: false });
    await vi.waitFor(async () =>
      expect((await finalCheckOf(id)).atEnd).toMatchObject([
        { state: "running" },
        { state: "to-come" },
      ]),
    );
    expect(await experimentNow(id)).toMatchObject({ state: "ended", finalCheckHasRun: false });
    // By the Experiment's own id, its room would read as taken by its own final check.
    const takenBy = vi.spyOn(room, "takenBy");
    room.takeFor(undefined);
    await vi.waitFor(() =>
      expect(takenBy).toHaveBeenLastCalledWith(
        expect.objectContaining({ id }),
        finalCheckouts.opened.at(-1)?.id,
      ),
    );
    const stopped = await send("POST", `/experiments/${id}/final-check/stop`);
    expect(await stopped.json()).toMatchObject({ isAskedFor: false, atEnd: null, canRun: true });

    checkouts.hangs = false;
    checkouts.outputs.set("node corrected.js", ["profit: 1", "profit: 2"]);
    expect((await runAgain(id)).status).toBe(200);
    await vi.waitFor(async () =>
      expect(await finalCheckOf(id)).toMatchObject({
        isAskedFor: false,
        canRun: false,
        atEnd: [{ score: { value: 1 } }, { score: { value: 2 }, holdsUp: true }],
      }),
    );
    await expectHidden(id, "node corrected.js");
  });

  it("runs again from its start after a restart", async () => {
    checkouts.outputs.set("run test", TWO_KEPT);
    checkouts.outputs.set(SECRET_COMMAND, ["profit: 501"]);
    const id = await startedWithFinalCheck({ tries: 1 });
    await ended(id);
    await running().settled();
    // As a restart during its final check left it.
    await office.app
      .get(ExperimentRepository)
      .saveProgress(id, { state: "running", endedAt: null });
    finalCheckouts.opened.length = 0;
    await running().takeUp();
    expect(await ended(id)).toMatchObject({ result: "better-found" });
    expect(finalCheckouts.opened.map(({ commit }) => commit)).toEqual(["c0ffee", "try-1"]);
    expect(await office.triesNow(id)).toHaveLength(1);
  });
});

it("keeps what the runs printed for 30 days after the end, and their scores for good", async () => {
  checkouts.outputs.set("run test", TWO_KEPT);
  checkouts.outputs.set(SECRET_COMMAND, ["profit: 501", "profit: 502", "profit: 533"]);
  const clock = office.app.get<ManualSchedule>(Schedule);
  const id = await startedWithFinalCheck({ tries: 1 });
  await ended(id);
  await running().settled();
  const { start } = await experimentNow(id);
  const before = await finalCheckOf(id);
  const scored = start?.runs.find(({ readings }) => readings.length > 0)?.id;
  const outputs = [
    `runs/${scored}`,
    ...[before.atStart, ...(before.atEnd ?? [])].map((run) => `final-check/runs/${run?.id}`),
  ].map((run) => `/experiments/${id}/${run}/output`);
  const read = () =>
    Promise.all(
      outputs.map(
        async (path) =>
          (await (await send("GET", path)).json()) as { output: string; removed: boolean },
      ),
    );
  const printed = ["score: 10", "profit: 501", "profit: 502", "profit: 533"];
  const kept = printed.map((output) => ({ output, removed: false }));
  office.app.get(RunOutputs).start();
  const in30Days = Date.now() + 30 * 24 * 60 * 60 * 1000;

  clock.setTime(new Date(in30Days - 60_000));
  await clock.runDaily(OUTPUT_SWEEP);
  expect(await read()).toEqual(kept);

  clock.setTime(new Date(in30Days + 60_000));
  expect(await read()).toEqual(kept.map(() => ({ output: "", removed: true })));
  await clock.runDaily(OUTPUT_SWEEP);
  const runs = office.app.get(ScoringRunRepository);
  expect(await runs.output(id, scored ?? "")).toBe("");
  const record = await office.app.get(FinalCheckRepository).record(id);
  expect([record.atStart, ...(record.atEnd ?? [])].map((run) => run?.output)).toEqual(["", "", ""]);
  expect(await finalCheckOf(id)).toEqual(before);
  expect((await experimentNow(id)).start).toEqual(start);
});

/** Every outcome told from now on. */
function outcomes(): ExperimentCameOut[] {
  const heard: ExperimentCameOut[] = [];
  office.app.get(EventBus).subscribe(ExperimentCameOut, (event) => {
    heard.push(event);
    return Promise.resolve();
  });
  return heard;
}

describe("what came out of an Experiment", () => {
  it("is told with the starting and the best score", async () => {
    checkouts.outputs.set("run test", TWO_KEPT);
    const heard = outcomes();
    const id = await office.startedTrying({ tries: 2 });
    await ended(id);
    await vi.waitFor(() => expect(heard).toHaveLength(1));
    expect(heard[0]).toMatchObject({
      experimentId: id,
      title: "Faster unit tests",
      outcome: { kind: "ended", tries: 2, startingScore: { value: 10, unit: "" }, bestScore: 6 },
    });
  });

  it("is told when no try beat the start, and not when a user stops it at once", async () => {
    checkouts.outputs.set("run test", ["score: 10"]);
    const heard = outcomes();
    await ended(await office.startedTrying({ tries: 1 }));
    await vi.waitFor(() =>
      expect(heard[0]?.outcome).toMatchObject({ kind: "ended", tries: 1, bestScore: null }),
    );

    const cutOff = await office.startedTrying({ tries: 5 }, 1);
    await vi.waitFor(async () => expect(await office.triesNow(cutOff)).toHaveLength(2));
    await send("POST", `/experiments/${cutOff}/stop`, { way: "now" });
    expect(await ended(cutOff)).toMatchObject({ result: "stopped" });
    await running().settled();
    expect(heard).toHaveLength(1);
  });
});
