import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TestApplication } from "../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../test/test-database.js";
import { appModuleIn, startWholeApp } from "./app.module.fixtures.js";
import { queriesOfRequest } from "./platform/system-health/system-health.fixtures.js";
import { SystemHealthRecorder } from "./platform/system-health/system-health-recorder.js";
import { SeededOffice, type RecordsAskedFor } from "./request-queries.fixtures.js";

/**
 * How many database queries the pages' reads make, in the whole app, as a decorator of another
 * module can add some (docs/design/page-speed.md, "How a regression is noticed"). Signing in is
 * left out: its reads come on top of every request's.
 */

const FEW_ROUNDS = 3;
const MORE_ROUNDS = 30;

interface CountedRoute {
  /** The most queries one request may make; lower it when a change saves some. */
  readonly limit: number;
  /**
   * Where the answer holds what the seed adds to: "" for the answer itself, `null` for an answer
   * that lists nothing, whose queries must not follow the records around it either.
   */
  readonly lists: string | null;
  readonly query?: (records: RecordsAskedFor) => string;
}

/** These make the same number of queries however many records there are. */
const LIMITS: Readonly<Record<string, CountedRoute>> = {
  "/tasks": { limit: 2, lists: "" },
  "/tasks/readiness": { limit: 2, lists: "" },
  "/tasks/:id": { limit: 2, lists: null },
  "/tasks/:taskId/conversation": { limit: 5, lists: null },
  "/tasks/:taskId/decisions/unanswered": { limit: 1, lists: "" },
  "/tasks/:id/history": { limit: 11, lists: "" },
  "/tasks/:id/stages": { limit: 5, lists: null },
  "/tasks/:id/timeline": { limit: 8, lists: null },
  "/initiatives": { limit: 2, lists: "" },
  "/initiatives/:id": { limit: 2, lists: "projectIds" },
  "/initiatives/:id/history": { limit: 14, lists: "" },
  "/projects": { limit: 4, lists: "" },
  "/projects/:id": { limit: 3, lists: null },
  "/roadmaps": { limit: 6, lists: "roadmaps" },
  "/roadmaps/:roadmapId": { limit: 7, lists: "items" },
  "/ideas": { limit: 1, lists: "" },
  "/waits": { limit: 4, lists: "waits" },
  "/roles": { limit: 5, lists: "" },
  "/people-working": { limit: 2, lists: "" },
  "/chats/activity": { limit: 1, lists: "" },
  "/threads/:id": { limit: 15, lists: null },
  "/decisions/open": { limit: 3, lists: "" },
  "/notifications": { limit: 2, lists: "" },
  "/now/since-you-left": { limit: 7, lists: "finished" },
  "/queue": { limit: 1, lists: "" },
  "/saved-views": { limit: 1, lists: "" },
  "/onboardings": { limit: 1, lists: "" },
  "/pipelines": { limit: 1, lists: "" },
  "/project-pipelines": { limit: 1, lists: "" },
  "/pull-requests": { limit: 1, lists: "pullRequests" },
  "/ci-runs": { limit: 1, lists: "runs" },
  "/ci-failures": {
    limit: 2,
    lists: "failure.runs",
    query: ({ taskId }) => `?taskId=${taskId}`,
  },
  "/issue-links": { limit: 2, lists: null, query: ({ taskId }) => `?taskId=${taskId}` },
  "/experiments/:id": { limit: 12, lists: null },
};

interface GrowingRoute extends CountedRoute {
  /** The most queries each round of the seed may add (`SeededOffice`); it only goes down. */
  readonly perRound: number;
  /** What it reads again for each record. */
  readonly because: string;
}

/**
 * These still read something for each record; `limit` is with few. Never add a route here to make
 * the test pass: read by a set of ids, as the routes above do, and move a route there once it does.
 */
const KNOWN_TO_GROW: Readonly<Record<string, GrowingRoute>> = {
  "/activity": {
    limit: 58,
    lists: "activities",
    perRound: 11,
    because: "3 for the Stages of each of 3 started Tasks, 2 for an Off-board Task",
  },
  "/now": {
    limit: 70,
    lists: "running",
    perRound: 12,
    because: "3 for the Stages of each of 4 started Tasks",
  },
  "/experiments": {
    limit: 16,
    lists: "experiments",
    perRound: 2,
    because: "each Experiment's Project, and who makes its tries",
  },
  "/usage-estimates": {
    limit: 24,
    lists: "",
    perRound: 4,
    because: "the done Tasks' runs and the engine cascade of each Project with Ready Tasks",
  },
  "/tasks/:taskId/threads": {
    limit: 30,
    lists: "",
    perRound: 5,
    because: "each Thread's messages and session, and the Brief of each person",
  },
  "/initiatives/:initiativeId/threads": {
    limit: 91,
    lists: "",
    perRound: 20,
    because: "each Thread's Brief reads the whole Initiative again",
  },
};

interface Reading {
  readonly queries: number;
  /** How many records the answer lists; null for a route that lists none. */
  readonly listed: number | null;
}

let folder: string;
let database: FreshTestDatabase;
let whole: TestApplication;
let withFew: ReadonlyMap<string, Reading>;
let withMany: ReadonlyMap<string, Reading>;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "office-request-queries-"));
  // Its own: another test file's rows would change the counts.
  database = await freshTestDatabase();
  whole = await startWholeApp(appModuleIn(folder, database.url));
  const office = new SeededOffice(whole.app);
  await office.prepare();
  await office.addRounds(FEW_ROUNDS);
  withFew = await readings(office.records);
  await office.addRounds(MORE_ROUNDS);
  withMany = await readings(office.records);
});

afterAll(async () => {
  await whole?.app.close();
  await database?.drop();
  await rm(folder, { recursive: true, force: true });
});

describe("the queries of one request", () => {
  it.each(Object.entries(LIMITS))(
    "GET %s makes as many with many records as with few, within its limit",
    (route, { limit }) => {
      const { few, many } = readingsOf(route);

      expect(many.queries).toBe(few.queries);
      expect(many.queries).toBeLessThanOrEqual(limit);
    },
  );

  it.each(Object.entries(KNOWN_TO_GROW))(
    "GET %s grows with its records no more than it is known to",
    (route, { limit, perRound, because }) => {
      const { few, many } = readingsOf(route);
      const added = (many.queries - few.queries) / MORE_ROUNDS;

      expect(few.queries).toBeLessThanOrEqual(limit);
      expect(added, `known: ${because}`).toBeLessThanOrEqual(perRound);
      expect(added, "it no longer grows: move it to LIMITS").toBeGreaterThan(0);
    },
  );
});

/** Both readings, once it is sure that the seed made the route answer more records. */
function readingsOf(route: string): { readonly few: Reading; readonly many: Reading } {
  const [few, many] = [withFew.get(route), withMany.get(route)];
  if (!few || !many) throw new Error(`GET ${route} wasn't read.`);
  if (few.listed !== null && many.listed !== null) {
    if (few.listed === 0 || many.listed < few.listed + MORE_ROUNDS) {
      throw new Error(`The seed gave GET ${route} ${few.listed}, then ${many.listed} records.`);
    }
  }
  return { few, many };
}

async function readings(records: RecordsAskedFor): Promise<ReadonlyMap<string, Reading>> {
  const read = new Map<string, Reading>();
  for (const [route, counted] of Object.entries({ ...LIMITS, ...KNOWN_TO_GROW })) {
    // The first request fills what the service keeps in memory.
    await reading(route, counted, records);
    read.set(route, await reading(route, counted, records));
  }
  return read;
}

async function reading(
  route: string,
  { lists, query }: CountedRoute,
  records: RecordsAskedFor,
): Promise<Reading> {
  const path = `${route.replace(/:\w+/, idFor(route, records))}${query?.(records) ?? ""}`;
  let answer: unknown;
  const queries = await queriesOfRequest(
    whole.app.get(SystemHealthRecorder, { strict: false }),
    "GET",
    `/api${route}`,
    async () => {
      const response = await fetch(`${whole.url}/api${path}`);
      answer = await response.json();
      if (!response.ok) throw new Error(`GET ${path}: ${JSON.stringify(answer)}`);
    },
  );
  return { queries, listed: lists === null ? null : listedIn(answer, lists) };
}

function idFor(route: string, records: RecordsAskedFor): string {
  const ids: Readonly<Record<string, string>> = {
    tasks: records.taskId,
    initiatives: records.initiativeId,
    projects: records.projectId,
    roadmaps: records.roadmapId,
    threads: records.threadId,
    experiments: records.experimentId,
  };
  return ids[route.split("/")[1] ?? ""] ?? "";
}

function listedIn(answer: unknown, path: string): number {
  let found = answer;
  for (const field of path === "" ? [] : path.split(".")) {
    found = (found as Readonly<Record<string, unknown>> | null)?.[field];
  }
  if (!Array.isArray(found)) throw new Error(`The answer has no list at "${path}".`);
  return found.length;
}
