import type { INestApplication } from "@nestjs/common";
import {
  SHELF_TOOL_CHANGE_LINE_MAX_LENGTH,
  SHELF_TOOL_NAME_MAX_LENGTH,
  SHELF_TOOL_WHAT_IT_DOES_MAX_LENGTH,
} from "@the-office/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../test/test-database.js";
import { DATABASE, type Database } from "../../../platform/database/database.js";
import { EventsModule } from "../../../platform/events/events.module.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import type { ManualSchedule } from "../../../platform/schedule/schedule.fixtures.js";
import { ScheduleModule } from "../../../platform/schedule/schedule.module.js";
import { PostgresShelfToolRepository } from "../adapters/postgres/postgres-shelf-tool-repository.js";
import { shelfToolFileContents } from "../adapters/postgres/shelf-tools.schema.js";
import { ShelfToolNotFound, ShelfToolRefused } from "../domain/shelf-tool-refused.js";
import { LINE_LIMITS } from "../domain/shelf-tool.js";
import { textOf, type FilesChange } from "../domain/tool-files.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import { REMOVED_TOOLS_SWEEP, ShelfTools } from "./shelf-tools.js";

const ANN = { kind: "user", user: { userId: "user-ann", name: "Ann Lee" } } as const;
const BY_CTO = {
  author: { kind: "person", roleKey: "cto", askedBy: ANN.user },
  threadId: null,
} as const;
const DETAILS = {
  name: "Bins",
  whatItDoes: "Says which bin goes out.",
  icon: "trash-2",
  colour: "green",
};
const DAY_MS = 24 * 60 * 60 * 1000;

let app: INestApplication;
let database: FreshTestDatabase;
let tools: ShelfTools;
let schedule: ManualSchedule;

beforeAll(async () => {
  database = await freshTestDatabase();
  ({ app } = await startTestApplication({
    database: { url: database.url },
    imports: [EventsModule, ScheduleModule],
    providers: [
      { provide: ShelfToolRepository, useClass: PostgresShelfToolRepository },
      ShelfTools,
    ],
  }));
  tools = app.get(ShelfTools);
  schedule = app.get(Schedule);
});

afterAll(async () => {
  await app.close();
  await database.drop();
});

function writes(files: Record<string, string>): FilesChange {
  return {
    write: Object.entries(files).map(([path, text]) => ({ path, text })),
    edit: [],
    remove: [],
  };
}

function aTool(page: string) {
  return tools.create(
    DETAILS,
    {
      changed: "The first version.",
      files: writes({
        "tool.json": '{"format":1,"page":"index.html"}',
        "index.html": page,
      }),
    },
    BY_CTO,
  );
}

async function contentsKept(): Promise<number> {
  return await app.get<Database>(DATABASE).$count(shelfToolFileContents);
}

describe("the Tool shelf", { timeout: 30_000 }, () => {
  it("checks each line by the length the contract tells", () => {
    expect(LINE_LIMITS).toEqual({
      name: SHELF_TOOL_NAME_MAX_LENGTH,
      whatItDoes: SHELF_TOOL_WHAT_IT_DOES_MAX_LENGTH,
      changed: SHELF_TOOL_CHANGE_LINE_MAX_LENGTH,
    });
  });

  it("saves each change as the next version, and goes back to an earlier one", async () => {
    const { id } = await aTool("<p>one</p>");

    await tools.change(
      id,
      1,
      { changed: " Says two. ", files: writes({ "index.html": "<p>two</p>" }) },
      BY_CTO,
    );
    expect(await tools.versions(id)).toMatchObject([
      { number: 2, changed: "Says two.", filesChanged: 1, madeFrom: 1, files: 2 },
      { number: 1, madeFrom: null, author: BY_CTO.author, files: 2 },
    ]);
    expect(textOf(await tools.file(id, 1, "index.html"))).toBe("<p>one</p>");

    expect(await tools.useVersion(id, 1)).toMatchObject({ versionInUse: 1, lastVersion: 2 });
    const third = await tools.change(
      id,
      1,
      { changed: "Says three.", files: writes({ "index.html": "<p>three</p>" }) },
      BY_CTO,
    );
    expect(third).toMatchObject({ versionInUse: 3, lastVersion: 3 });
    await expect(tools.useVersion(id, 9)).rejects.toThrow("Version 9 isn't among");
  });

  it("lets only one of two changes made from the same version through", async () => {
    const { id } = await aTool("<p>one</p>");
    const change = (word: string) =>
      tools.change(id, 1, { changed: word, files: writes({ "index.html": word }) }, BY_CTO);

    const outcomes = await Promise.allSettled([change("left"), change("right")]);

    expect(outcomes.map(({ status }) => status).toSorted()).toEqual(["fulfilled", "rejected"]);
    expect(await tools.versions(id)).toHaveLength(2);
  });

  it("refuses a change with every problem at once, saving nothing", async () => {
    const refused = tools.create(
      { ...DETAILS, name: " " },
      { changed: "", files: writes({ "index.html": '<script src="gone.js"></script>' }) },
      BY_CTO,
    );

    await expect(refused).rejects.toThrow(ShelfToolRefused);
    await expect(refused).rejects.toMatchObject({
      reasons: [
        "The name is empty.",
        "The line saying what changed is empty.",
        "The tool has no tool.json, its declaration.",
        "index.html loads gone.js, which isn't in the tool.",
      ],
    });
  });

  it("keeps the newest 100 versions, and always the one in use", async () => {
    const { id } = await aTool("0");
    for (let from = 1; from <= 100; from++) {
      await tools.change(
        id,
        from,
        { changed: "Counts on.", files: writes({ "index.html": `${from}` }) },
        BY_CTO,
      );
    }
    const kept = await tools.versions(id);
    expect(kept).toHaveLength(100);
    expect(kept.at(-1)?.number).toBe(2);
    await expect(tools.useVersion(id, 1)).rejects.toThrow(
      "Version 1 isn't among the versions kept.",
    );
  });

  it("removes a tool, restores it, and deletes it for good after 30 days", async () => {
    const { id } = await aTool("<p>only here</p>");
    await tools.switchOff(id, ANN);
    await tools.remove(id, ANN);

    await expect(tools.get(id)).rejects.toThrow(ShelfToolNotFound);
    await expect(tools.rename(id, { name: "Other" })).rejects.toThrow(ShelfToolNotFound);
    expect(await tools.removed()).toMatchObject([{ id, removed: { by: ANN } }]);
    expect(await tools.restore(id)).toMatchObject({ removed: null, switchedOff: { by: ANN } });
    await expect(tools.deleteForGood(id)).rejects.toThrow(ShelfToolNotFound);

    await tools.remove(id, ANN);
    await schedule.runDaily(REMOVED_TOOLS_SWEEP);
    expect(await tools.removed()).toHaveLength(1);
    const before = await contentsKept();

    schedule.setTime(new Date(Date.now() + 31 * DAY_MS));
    await schedule.runDaily(REMOVED_TOOLS_SWEEP);
    schedule.followSystemTime();

    expect(await tools.removed()).toEqual([]);
    expect(await contentsKept()).toBe(before - 1);
  });
});
