import type {
  Experiment,
  ExperimentTries,
  ExperimentTryChanges,
  ExperimentTryDetail,
} from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { experimentsApp } from "../../experiments-app.fixtures.js";

const office = experimentsApp();
const { checkouts, send, setUp, saveFinalCheck, called, experimentNow, startedTrying, ended } =
  office;

async function got<Answer>(path: string): Promise<Answer> {
  const response = await send("GET", path);
  expect(response.status).toBe(200);
  return (await response.json()) as Answer;
}

/** Ended after two tries: the first kept at 8, the second undone at 9. */
async function twoTries(): Promise<string> {
  // The start twice, try 1, the best again before it is kept, then try 2.
  checkouts.outputs.set("run test", [
    "score: 10",
    "score: 10",
    "score: 8",
    "score: 10",
    "score: 9",
  ]);
  const id = await startedTrying({ tries: 2 });
  await ended(id);
  return id;
}

describe("an Experiment's tries as they are read", () => {
  it("lists them, and reads one with its runs", async () => {
    const id = await twoTries();
    const { tries } = await got<ExperimentTries>(`/experiments/${id}/tries`);
    expect(tries).toMatchObject([
      { number: 1, state: "finished", result: "kept", change: "Change 1", why: null },
      { number: 2, state: "finished", result: "undone", standing: 9 },
    ]);

    const first = await got<ExperimentTryDetail>(`/experiments/${id}/tries/1`);
    expect(first).toMatchObject({ number: 1, score: { value: 8 } });
    expect(first.runs.map(({ ofBest, state }) => [ofBest, state])).toEqual([
      [false, "done"],
      [true, "done"],
    ]);

    const missing = await send("GET", `/experiments/${id}/tries/9`);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ message: "The Experiment has no try 9." });
  });

  it("shows what a try changed alone, or since the start", async () => {
    const id = await twoTries();
    const changes = async (of: string) =>
      (await got<ExperimentTryChanges>(`/experiments/${id}/tries/2/changes?of=${of}`)).diff;
    expect(await changes("try")).toBe("try-1..try-2");
    expect(await changes("all")).toBe("c0ffee..try-2");
  });

  it("tells how far the tries are and how they ended", async () => {
    const id = await twoTries();
    expect((await experimentNow(id)).progress).toMatchObject({
      finished: [
        { number: 1, result: "kept", standing: 8 },
        { number: 2, result: "undone", standing: 9 },
      ],
      running: null,
      best: { number: 1, change: "Change 1", standing: 8 },
      nothingBetterInARow: 1,
      tokensSpent: 2000,
      end: { result: "better-found", reason: "its budget in tries is spent", agentsWords: null },
    });

    const { text } = await called("read_experiment", { experimentId: id });
    expect(text).toContain("Ended after 2 tries: its budget in tries is spent");
    expect(text).toContain("2 finished, 2000 tokens spent");
    expect(text).toContain("The best: try 1, 8 beside the start");
    expect(text).toContain("- Try 1, kept, 8: Change 1");
    expect(text).toContain("- Try 2, undone, 9: Change 2 (The score didn't improve");
  });

  it("tells the tries' own session nothing of a final check", async () => {
    const { id } = (await setUp()) satisfies Experiment;
    await saveFinalCheck(id);
    const answers = async (sessionId: string) =>
      [
        await called("read_experiment", { experimentId: id }, sessionId),
        await called("list_experiments", {}, sessionId),
      ].map(({ text }) => text.toLowerCase());
    office.triesOf = id;
    for (const text of await answers("session-tries")) {
      expect(text).toContain("faster unit tests");
      expect(text).not.toContain("final check");
    }
    for (const text of await answers("session-cto")) expect(text).toContain("final check");
  });
});
