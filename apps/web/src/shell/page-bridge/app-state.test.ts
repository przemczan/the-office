import { QueryClient, queryOptions } from "@tanstack/react-query";
import type { ExperimentFinalCheckAnswer } from "@the-office/contracts";
import { expect, it } from "vitest";
import { experimentQueries } from "../../api/experiments.ts";
import { readAppState } from "./app-state.ts";

const EXPERIMENT_ID = "7b2d3c4e-5f6a-4b7c-9d8e-0f1a2b3c4d01";
const RUN_ID = "7b2d3c4e-5f6a-4b7c-9d8e-0f1a2b3c4d70";

it("gives a query's data only for the key asked for", async () => {
  const queryClient = new QueryClient();
  const tasks = queryOptions({ queryKey: ["tasks"], queryFn: () => ["Quote faster"] });
  await queryClient.fetchQuery(tasks);
  const listed = readAppState(queryClient, {});
  expect(listed.items).toMatchObject([{ key: '["tasks"]', status: "success" }]);
  expect(listed).not.toHaveProperty("data");
  expect(readAppState(queryClient, { queryKey: '["tasks"]' })).toMatchObject({
    data: '["Quote faster"]',
  });
});

it("neither lists an Experiment's final check nor gives it by its key", async () => {
  const queryClient = new QueryClient();
  const finalCheck = experimentQueries.finalCheck(EXPERIMENT_ID);
  const output = experimentQueries.finalCheckOutput(EXPERIMENT_ID, RUN_ID);
  const answer: ExperimentFinalCheckAnswer = {
    finalCheck: {
      commandLine: "node hidden.ts",
      better: "lower",
      label: "score",
      timeLimitMinutes: 30,
      dataFolder: "/srv/unseen",
    },
    problems: [],
    atStart: null,
    atEnd: null,
    isAskedFor: false,
    canRun: false,
  };
  await queryClient.fetchQuery({ ...finalCheck, queryFn: () => answer });
  await queryClient.fetchQuery({
    ...output,
    queryFn: () => ({ output: "score: 23.5", removed: false }),
  });
  for (const { queryKey } of [finalCheck, output]) {
    expect(queryClient.getQueryData(queryKey)).toBeDefined();
    expect(readAppState(queryClient, { queryKey: JSON.stringify(queryKey) })).toEqual({
      items: [],
      remaining: 0,
      nextBefore: null,
      data: null,
    });
  }
});
