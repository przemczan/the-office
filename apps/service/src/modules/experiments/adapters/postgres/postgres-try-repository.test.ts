import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { NEW_EXPERIMENT_SETUP } from "@the-office/contracts";
import { afterAll, beforeAll, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import type { ScoringRun } from "../../domain/experiment-start.js";
import { begunTry, NO_PROGRESS } from "../../domain/experiment-try.js";
import { PostgresExperimentRepository } from "./postgres-experiment-repository.js";
import { PostgresScoringRunRepository } from "./postgres-scoring-run-repository.js";
import { PostgresTryRepository } from "./postgres-try-repository.js";

const NOW = new Date("2026-12-26T10:00:00Z");
const HOLD = { reason: "Used up", until: NOW, heldFor: null };

let app: INestApplication;
let experiments: PostgresExperimentRepository;
let tries: PostgresTryRepository;
let runs: PostgresScoringRunRepository;

beforeAll(async () => {
  ({ app } = await startTestApplication({
    database: true,
    providers: [PostgresExperimentRepository, PostgresTryRepository, PostgresScoringRunRepository],
  }));
  experiments = app.get(PostgresExperimentRepository);
  tries = app.get(PostgresTryRepository);
  runs = app.get(PostgresScoringRunRepository);
});

afterAll(() => app.close());

async function anExperiment(): Promise<string> {
  const id = randomUUID();
  await experiments.add({
    ...NEW_EXPERIMENT_SETUP,
    title: "Faster unit tests",
    roleKey: "developer",
    id,
    projectId: "app",
    state: "running",
    setUpBy: { kind: "user", userId: "ana", name: "Ana" },
    createdAt: NOW,
    changedAt: NOW,
  });
  return id;
}

function aRun(position: number): ScoringRun {
  const command = { name: "test", commandLine: "run test" };
  const step = { kind: "score", check: null, command, run: 1, runs: 1, timeLimitMinutes: 30 };
  return { id: randomUUID(), position, step, startedAt: NOW, end: null } as ScoringRun;
}

it("keeps the tries in order, each with what is saved of it, until they are removed", async () => {
  const id = await anExperiment();
  await tries.add(id, begunTry(2, "best", NOW));
  await tries.add(id, begunTry(1, "start", NOW));
  const score = { value: 9.5, unit: "s", spread: 0, varying: false };
  const finished = {
    state: "finished",
    commit: "c0ffee",
    result: "kept",
    finishedAt: NOW,
    score,
    standing: 9.5,
    checks: [{ state: "passed", number: null }],
  } as const;
  await tries.save(id, 1, finished);

  expect(await tries.of(id)).toEqual([
    { ...begunTry(1, "start", NOW), ...finished },
    begunTry(2, "best", NOW),
  ]);
  await tries.remove(id, 2);
  expect(await tries.of(id)).toHaveLength(1);
  await experiments.remove(id);
  expect(await tries.of(id)).toEqual([]);
});

it("keeps a try's runs apart from the start's, with which scored the best", async () => {
  const id = await anExperiment();
  const [ofStart, ofBest, own] = [aRun(0), aRun(0), aRun(1)];
  await runs.add(id, ofStart);
  await runs.add(id, own, { number: 1, ofBest: false });
  await runs.add(id, ofBest, { number: 1, ofBest: true });

  expect((await runs.of([id])).get(id)).toEqual([ofStart]);
  expect(await runs.ofTry(id, 1)).toEqual([
    { ...ofBest, ofBest: true },
    { ...own, ofBest: false },
  ]);
  await runs.removeOfTry(id, 1);
  expect(await runs.ofTry(id, 1)).toEqual([]);
  expect((await runs.of([id])).get(id)).toEqual([ofStart]);
});

it("saves only the progress given, and adds up the tokens", async () => {
  const id = await anExperiment();
  await Promise.all([
    experiments.saveProgress(id, { stopAfterTry: true }),
    experiments.saveProgress(id, { state: "held", hold: HOLD }),
    experiments.addTokens(id, 1_000),
    experiments.addTokens(id, 500),
  ]);

  expect(await experiments.find(id)).toMatchObject({
    experiment: { state: "held", title: "Faster unit tests" },
    progress: {
      ...NO_PROGRESS,
      stopAfterTry: true,
      hold: HOLD,
      tokensSpent: 1_500,
    },
  });
});
