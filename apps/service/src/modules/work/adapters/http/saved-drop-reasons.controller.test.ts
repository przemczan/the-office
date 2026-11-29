import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  savedDropReasonListSchema,
  savedDropReasonSchema,
  workRefusalSchema,
  type SavedDropReason,
} from "@the-office/contracts";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  sendJson,
  startWorkApplication,
  webEventsOf,
  type WorkApplication,
} from "../../work-application.fixtures.js";

let officeData: string;
let work: WorkApplication;
const saved: string[] = [];

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "drop-reasons-http-"));
});

afterAll(async () => {
  await rm(officeData, { recursive: true, force: true });
});

beforeEach(async () => {
  work = await startWorkApplication(officeData);
});

afterEach(async () => {
  // Every test file shares the database: the reasons added here go.
  for (const id of saved.splice(0)) await sendJson(work, "DELETE", `/drop-reasons/${id}`);
  await work.app.close();
});

/** Words no other test's reason has, as they share the database. */
function words(text: string): string {
  return `${text} ${randomUUID().slice(0, 8)}`;
}

async function add(body: unknown): Promise<Response> {
  const response = await sendJson(work, "POST", "/drop-reasons", body);
  if (response.status === 200) {
    saved.push(savedDropReasonSchema.parse(await response.clone().json()).id);
  }
  return response;
}

async function list(): Promise<SavedDropReason[]> {
  const response = await sendJson(work, "GET", "/drop-reasons");
  return savedDropReasonListSchema.parse(await response.json());
}

describe("/api/drop-reasons", () => {
  it("adds a reason with trimmed words, lists it, renames it and removes it, announcing each", async () => {
    const text = words("Out of scope");

    const response = await add({ words: `  ${text} ` });

    expect(response.status).toBe(200);
    const reason = savedDropReasonSchema.parse(await response.json());
    expect(reason).toMatchObject({ words: text, lastUsedAt: null });
    expect(await list()).toContainEqual(reason);
    expect(webEventsOf(work)).toEqual([{ type: "drop-reasons.changed" }]);

    const renamed = words("Too risky");
    const rename = await sendJson(work, "PUT", `/drop-reasons/${reason.id}`, { words: renamed });
    expect(savedDropReasonSchema.parse(await rename.json())).toMatchObject({
      id: reason.id,
      words: renamed,
    });

    const removal = await sendJson(work, "DELETE", `/drop-reasons/${reason.id}`);
    expect(removal.status).toBe(200);
    expect((await list()).map(({ id }) => id)).not.toContain(reason.id);
    expect(webEventsOf(work)).toHaveLength(3);
    saved.length = 0;
  });

  it("refuses words another reason has, ignoring case, and empty words, with the reasons", async () => {
    const text = words("Taken");
    await add({ words: text });
    work.published.length = 0;

    const taken = await add({ words: text.toUpperCase() });

    expect(taken.status).toBe(422);
    expect(workRefusalSchema.parse(await taken.json()).reasons).toEqual([
      `Another saved reason already has those words: "${text.toUpperCase()}".`,
    ]);
    expect((await add({ words: "  " })).status).toBe(400);
    expect(work.published).toEqual([]);
  });

  it("answers 404 for a reason there is none of", async () => {
    const id = randomUUID();
    expect((await sendJson(work, "PUT", `/drop-reasons/${id}`, { words: "x" })).status).toBe(404);
    expect((await sendJson(work, "DELETE", `/drop-reasons/${id}`)).status).toBe(404);
  });
});
