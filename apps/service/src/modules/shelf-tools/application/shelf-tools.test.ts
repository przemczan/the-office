import type { INestApplication } from "@nestjs/common";
import {
  SHELF_TOOL_CHANGE_LINE_MAX_LENGTH,
  SHELF_TOOL_NAME_MAX_LENGTH,
  SHELF_TOOL_WHAT_IT_DOES_MAX_LENGTH,
} from "@the-office/contracts";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../test/test-database.js";
import { DATABASE, type Database } from "../../../platform/database/database.js";
import { EventsModule } from "../../../platform/events/events.module.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import type { ManualSchedule } from "../../../platform/schedule/schedule.fixtures.js";
import { ScheduleModule } from "../../../platform/schedule/schedule.module.js";
import { PostgresShelfToolRepository } from "../adapters/postgres/postgres-shelf-tool-repository.js";
import {
  shelfToolAccessGiven,
  shelfToolFileContents,
  shelfTools,
} from "../adapters/postgres/shelf-tools.schema.js";
import { ShelfToolNotFound, ShelfToolRefused } from "../domain/shelf-tool-refused.js";
import { LINE_LIMITS } from "../domain/shelf-tool.js";
import type { RowToGive } from "../domain/access-by-person.js";
import type { AccessKey, ToolAccess } from "../domain/tool-access.js";
import { textOf, type FilesChange } from "../domain/tool-files.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import {
  A_USER,
  EVERYWHERE,
  inProjects,
  officeRecordStandIns,
  RecordedPeople,
} from "../shelf-tools.fixtures.js";
import { REMOVED_TOOLS_SWEEP, ShelfTools, type VersionChange } from "./shelf-tools.js";
import { ToolPages } from "./tool-pages.js";

const ANN = { kind: "user", user: { userId: "user-ann", name: "Ann Lee" } } as const;
const BY_CTO = {
  author: { kind: "person", roleKey: "cto", askedBy: ANN.user },
  threadId: null,
  rights: {
    web: true,
    anyCommand: true,
    captureIdeas: true,
    createTasks: true,
    changeWork: true,
    moveWork: true,
    readFiles: true,
    writeFiles: true,
    lookAtApps: true,
    closedApps: { status: [], logs: [] },
  },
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
const officePeople = new RecordedPeople();

beforeAll(async () => {
  database = await freshTestDatabase();
  ({ app } = await startTestApplication({
    database: { url: database.url },
    imports: [EventsModule, ScheduleModule],
    providers: [
      { provide: ShelfToolRepository, useClass: PostgresShelfToolRepository },
      ...officeRecordStandIns(undefined, undefined, undefined, undefined, officePeople),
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

function declaringSites(sites: Record<string, string> | undefined) {
  return {
    changed: "Its sites.",
    files: writes({
      "tool.json": JSON.stringify({ format: 1, page: "index.html", sites }),
      "index.html": "<p></p>",
    }),
  };
}

/** A tool whose version 1 names `sites` and is in use, and what saves the next version. */
async function namingSites(sites: Record<string, string> | undefined) {
  const { id } = await tools.create(DETAILS, declaringSites(sites), BY_CTO);
  let version = 1;
  return {
    id,
    next: (named: Record<string, string> | undefined) =>
      tools.change(id, version++, declaringSites(named), BY_CTO),
  };
}

async function contentsKept(): Promise<number> {
  return await app.get<Database>(DATABASE).$count(shelfToolFileContents);
}

describe("the sites a version names", { timeout: 30_000 }, () => {
  const [A, B] = [{ "a.example": "To read." }, { "b.example": "To read more." }];

  it("hold the tool from the first version that names any, and wait once one adds a site", async () => {
    const { id, next } = await namingSites(undefined);
    expect((await tools.get(id)).sites).toBeNull();
    expect(await next(A)).toMatchObject({ versionInUse: 2, sites: ["a.example"] });

    const added = await next({ ...A, ...B });
    expect(added).toMatchObject({ versionInUse: 2, waitingVersion: 3, sites: ["a.example"] });
    expect(
      (await tools.waitingVersions()).find(({ tool }) => tool.id === id)?.asksForSites,
    ).toEqual(["b.example"]);
    expect(await tools.useReviewed(id, 3, { access: {} }, A_USER)).toMatchObject({
      versionInUse: 3,
      sites: ["a.example"],
    });
    const allowing = await tools.setSites(id, 3, { site: "b.example", allowed: true }, A_USER);
    expect(allowing.sites).toHaveLength(2);
    expect(await next(B)).toMatchObject({ versionInUse: 4, sites: ["b.example"] });
  });

  it("are left for the whole internet only by a review that says so", async () => {
    const { id, next } = await namingSites(A);
    expect(await next(undefined)).toMatchObject({ versionInUse: 1, waitingVersion: 2 });
    expect((await tools.waitingVersions()).at(-1)?.asksForSites).toBe("whole-internet");
    expect((await tools.useReviewed(id, 2, { access: {} }, A_USER)).sites).toEqual(["a.example"]);
    expect((await tools.setSites(id, 2, "whole-internet", A_USER)).sites).toBeNull();
    // A page read before that shows the one site still: setting it never holds the tool again.
    await expect(
      tools.setSites(id, 2, { site: "a.example", allowed: false }, A_USER),
    ).rejects.toThrow("any address on the internet now");

    await tools
      .useReviewed(id, 1, { access: {} }, A_USER)
      .catch(() => tools.useVersion(id, 1, ANN));
    await tools.remove(id, ANN);
    expect((await tools.restore(id)).sites).toEqual([]);
  });
});

describe("a tool held to its named sites", { timeout: 30_000 }, () => {
  const INLINE = "<p onclick='go()'></p><script>go()</script>";
  const NO_SITES = '{"format":1,"page":"index.html","sites":{}}';

  it("is refused a version with a script inside its HTML, which any other tool may have", async () => {
    const { id } = await aTool(INLINE);
    const named = { changed: "Its sites.", files: writes({ "tool.json": NO_SITES }) };

    const refusal = await tools.change(id, 1, named, BY_CTO).catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(ShelfToolRefused);
    expect((refusal as ShelfToolRefused).reasons).toEqual([
      expect.stringContaining("index.html has the attribute onclick"),
      expect.stringContaining("index.html has a script written inside it"),
    ]);
  });

  it("has its scripts served without peer connections, a page opened before it was held too", async () => {
    const pages = new ToolPages(
      tools,
      app.get(ShelfToolRepository),
      { read: async () => new Uint8Array() },
      schedule,
    );
    const { id } = await tools.create(
      DETAILS,
      {
        changed: "The first version.",
        files: writes({
          "tool.json": '{"format":1,"page":"index.html"}',
          "index.html": "<p></p>",
          "main.js": "go();\n",
          "part.mjs": "go();\n",
          "words.css": "p {}\n",
        }),
      },
      BY_CTO,
    );
    const { pass } = await pages.open(id, { base: "dark", colours: {} } as never);
    const served = async (path: string) => {
      const file = await pages.file(pass, path);
      return { held: file?.held, text: new TextDecoder().decode(file?.content) };
    };
    expect(await served("main.js")).toEqual({ held: false, text: "go();\n" });

    const named = { changed: "Its sites.", files: writes({ "tool.json": NO_SITES }) };
    await tools.change(id, 1, named, BY_CTO);

    for (const script of ["main.js", "part.mjs", "office.js"]) {
      const { held, text } = await served(script);
      expect(held).toBe(true);
      expect(text.split("\n", 1)[0]).toContain("RTCPeerConnection");
    }
    expect(await served("words.css")).toEqual({ held: true, text: "p {}\n" });
  });
});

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

    expect(await tools.useVersion(id, 1, ANN)).toMatchObject({ versionInUse: 1, lastVersion: 2 });
    const third = await tools.change(
      id,
      1,
      { changed: "Says three.", files: writes({ "index.html": "<p>three</p>" }) },
      BY_CTO,
    );
    expect(third).toMatchObject({ versionInUse: 3, lastVersion: 3 });
    await expect(tools.useVersion(id, 9, ANN)).rejects.toThrow("Version 9 isn't among");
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
    await expect(tools.useVersion(id, 1, ANN)).rejects.toThrow(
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

const TASKS = { "read-tasks": "To see what is Done." };
const asking = (access: object) => ({
  changed: "Declares it.",
  files: writes({
    "tool.json": JSON.stringify({ format: 1, page: "index.html", access }),
    "index.html": "<p>it</p>",
  }),
});
const accessOf = async (id: string): Promise<ToolAccess> => (await tools.get(id)).access;
const waitsForOf = async (id: string, version: number) =>
  (await tools.versions(id)).find(({ number }) => number === version)?.waitsFor;

/** Makes a tool of this declaration, with a background.js in it. */
function declaring(declared: object) {
  return tools.create(
    { name: "Radar", whatItDoes: "Watches.", icon: "radar", colour: "green" },
    {
      changed: "Made it.",
      files: {
        write: [
          {
            path: "tool.json",
            text: JSON.stringify({ format: 1, page: "index.html", ...declared }),
          },
          { path: "index.html", text: "<p>Hi</p>" },
          { path: "background.js", text: "" },
        ],
        edit: [],
        remove: [],
      },
    },
    BY_CTO,
  );
}

async function reasonsAgainst(declared: object): Promise<readonly string[]> {
  try {
    await declaring(declared);
    return [];
  } catch (error) {
    if (error instanceof ShelfToolRefused) return error.reasons;
    throw error;
  }
}

describe("a tool's background part", { timeout: 30_000 }, () => {
  const background = {
    file: "background.js",
    events: ["request.answered"],
    why: "To tick it off.",
  };
  const HOURLY = { every: 60, why: "To look." };

  it("is asked for as access, by its own reason", async () => {
    const access = { "read-tasks": "To see it." };
    const { id } = await declaring({
      access,
      background: { ...background, events: ["task.done"] },
    });

    const [version] = await tools.versions(id);
    expect(version?.declaration).toMatchObject({
      access: { ...access, "run-in-background": background.why },
      background: { file: background.file, events: ["task.done"] },
    });
    const { access: given } = await tools.useReviewed(
      id,
      1,
      {
        access: { "run-in-background": "allowed" },
      },
      A_USER,
    );
    expect(given).toEqual({ "run-in-background": "allowed" });
  });

  it.each([
    [{ background: { ...background, events: ["task.done"] } }, /task\.done needs "read-tasks"/],
    [{ background: { ...background, events: ["clock"] } }, /"clock", which this Office doesn't/],
    [{ background: { ...background, events: [] } }, /needs "events"/],
    [
      { background: { ...background, events: ["request.answered", "request.answered"] } },
      /more than once/,
    ],
    [{ background: { ...background, file: "gone.js" } }, /gone\.js, which isn't in the tool/],
    [{ background: { ...background, why: "" } }, /needs "why"/],
    [{ background: { ...background, every: "hour" } }, /has "every"/],
    [{ access: { "run-in-background": "Why." } }, /by its "background", not in "access"/],
    [{ access: { "run-on-schedule": "Why." } }, /by the "schedule" in its "background"/],
    [{ background: { ...background, events: ["schedule.due"] } }, /by its "schedule", not in/],
    [{ background: { file: "background.js", why: "Why.", schedule: HOURLY } }, /has none of/],
    [{ background: { ...background, schedule: { every: 60 } } }, /"schedule" needs "why"/],
    [{ background: { ...background, schedule: { ...HOURLY, every: 7 } } }, /every 15 or 30/],
    [{ background: { ...background, schedule: { ...HOURLY, times: ["06:00"] } } }, /"schedule" in/],
    [
      { background: { ...background, schedule: { times: ["06:00", "06:10"], why: "Why." } } },
      /At least 15 minutes apart/,
    ],
  ])("is refused when declared as %j", async (declared, reason) => {
    expect(await reasonsAgainst(declared)).toEqual([expect.stringMatching(reason)]);
  });

  it("may have a schedule alone, whose times the user changes as they allow it", async () => {
    const { id } = await declaring({
      background: { file: "background.js", schedule: { times: ["18:00", "06:00"], why: "Daily." } },
    });
    const weekdays = [1, 2, 3, 4, 5, 6, 7];
    const [version] = await tools.versions(id);
    expect(version?.declaration).toMatchObject({
      access: { "run-on-schedule": "Daily." },
      background: {
        events: [],
        schedule: { kind: "times-of-day", times: ["06:00", "18:00"], weekdays },
      },
    });
    const used = await tools.useReviewed(
      id,
      1,
      {
        access: { "run-on-schedule": "allowed" },
        schedule: { kind: "times-of-day", times: ["07:00"], weekdays: [5, 1] },
      },
      A_USER,
    );
    expect(used.schedule).toEqual({ kind: "times-of-day", times: ["07:00"], weekdays: [1, 5] });
    expect(used.scheduleNextDueAt).toBeInstanceOf(Date);
  });

  it("stays stopped, for its first reason, until it is started again", async () => {
    const { id } = await declaring({});
    await tools.stopBackground(id, "failing");

    const { backgroundStopped } = await tools.stopBackground(id, "too-often");
    expect(backgroundStopped).toMatchObject({ why: "failing" });

    const again = await tools.startBackgroundAgain(id);
    expect(again).toMatchObject({
      backgroundStopped: null,
      backgroundResumedAt: expect.any(Date) as Date,
    });
    expect(await tools.get(id)).toEqual(again);
  });
});

describe("a version that waits for the user", { timeout: 30_000 }, () => {
  it("asks for more, and leaves the one in use going on until the user reviewed it", async () => {
    const { id } = await aTool("<p>one</p>");

    expect(await tools.change(id, 1, asking(TASKS), BY_CTO)).toMatchObject({
      versionInUse: 1,
      waitingVersion: 2,
      access: {},
    });
    expect(
      await tools.useReviewed(id, 2, { access: { "read-tasks": "allowed" } }, A_USER),
    ).toMatchObject({
      versionInUse: 2,
      waitingVersion: null,
      access: { "read-tasks": "allowed" },
    });

    expect(await tools.change(id, 2, asking(TASKS), BY_CTO)).toMatchObject({
      versionInUse: 3,
      access: { "read-tasks": "allowed" },
    });
    const more = { ...TASKS, "read-ideas": "To list them." };
    expect(await tools.change(id, 3, asking(more), BY_CTO)).toMatchObject({
      versionInUse: 3,
      waitingVersion: 4,
      access: { "read-tasks": "allowed" },
    });
    // Used without it: what was allowed stays, and the new part stays Off.
    expect(await tools.useReviewed(id, 4, { access: {} }, A_USER)).toMatchObject({
      versionInUse: 4,
      access: { "read-tasks": "allowed" },
    });
    expect(await tools.change(id, 4, asking({}), BY_CTO)).toMatchObject({ access: {} });
  });

  it("waits as a tool's first, with none in use", async () => {
    const { id, versionInUse, waitingVersion } = await tools.create(DETAILS, asking(TASKS), BY_CTO);
    expect([versionInUse, waitingVersion]).toEqual([null, 1]);
    await expect(tools.keepUnused(id, 1)).rejects.toThrow("No version of this tool is in use yet");
    await expect(tools.giveAccess(id, 1, "read-tasks", "allowed", A_USER)).rejects.toThrow(
      "No version is in use yet",
    );
    expect(await tools.useReviewed(id, 1, { access: {} }, A_USER)).toMatchObject({
      versionInUse: 1,
    });
  });

  it("waits for what its maker may not do, and so does one made from it", async () => {
    const { id } = await aTool("<p>one</p>");
    const withoutWeb = {
      ...BY_CTO,
      rights: {
        web: false,
        anyCommand: false,
        captureIdeas: true,
        createTasks: true,
        changeWork: true,
        moveWork: true,
        readFiles: true,
        writeFiles: true,
        lookAtApps: true,
        closedApps: { status: [], logs: [] },
      },
    };
    await tools.change(id, 1, asking({}), withoutWeb);
    expect(await waitsForOf(id, 2)).toEqual([{ kind: "maker-lacks", lacks: ["web"] }]);
    await expect(tools.change(id, 1, asking({}), BY_CTO)).rejects.toThrow(
      "Version 2 waits for the user",
    );

    expect(await tools.change(id, 2, asking({}), BY_CTO)).toMatchObject({ waitingVersion: 3 });
    expect(await waitsForOf(id, 3)).toEqual([{ kind: "made-from-waiting", version: 2 }]);
    expect(await tools.keepUnused(id, 3)).toMatchObject({ versionInUse: 1, waitingVersion: null });

    // Kept unused, it still needs the review: a person leaves it waiting, a user is told so.
    await expect(tools.useVersion(id, 3, ANN)).rejects.toThrow("once you reviewed it");
    expect(await tools.useVersion(id, 3, BY_CTO.author)).toMatchObject({ waitingVersion: 3 });
    await tools.useReviewed(id, 3, { access: {} }, A_USER);
    expect(await waitsForOf(id, 3)).toEqual([]);
  });

  it("waits for the home network and Stats though they are allowed already", async () => {
    const access = { "reach-home-network": "The meter.", "read-stats": "The tokens." };
    const inAChat = {
      ...BY_CTO,
      rights: {
        web: true,
        anyCommand: false,
        captureIdeas: true,
        createTasks: true,
        changeWork: true,
        moveWork: true,
        readFiles: true,
        writeFiles: true,
        lookAtApps: true,
        closedApps: { status: [], logs: [] },
      },
    };
    const { id } = await tools.create(DETAILS, asking(access), inAChat);
    await tools.useReviewed(
      id,
      1,
      {
        access: { "reach-home-network": "allowed", "read-stats": "allowed" },
      },
      A_USER,
    );

    expect(await tools.change(id, 1, asking(access), inAChat)).toMatchObject({ waitingVersion: 2 });
    expect(await waitsForOf(id, 2)).toEqual([
      { kind: "maker-lacks", lacks: ["read-stats", "reach-home-network"] },
    ]);
  });

  it("waits when its maker may not create what it creates, and has creates alone Asked first", async () => {
    const access = { "read-tasks": "To list.", "create-ideas": "Notes.", "create-tasks": "Bins." };
    const asksForIdeas = { ...BY_CTO, rights: { ...BY_CTO.rights, createTasks: false } };
    const { id } = await tools.create(DETAILS, asking(access), asksForIdeas);
    expect(await waitsForOf(id, 1)).toEqual([{ kind: "maker-lacks", lacks: ["create-tasks"] }]);

    await expect(
      tools.useReviewed(id, 1, { access: { "read-tasks": "asked" } }, A_USER),
    ).rejects.toThrow(
      "Only creating, changing and starting work and asking people can be set to Asked first.",
    );
    const set = {
      "read-tasks": "allowed",
      "create-ideas": "asked",
      "create-tasks": "asked",
    } as const;
    expect(await tools.useReviewed(id, 1, { access: set }, A_USER)).toMatchObject({ access: set });
    // Asked first is given already, so the next version asks for nothing more.
    expect(await tools.change(id, 1, asking(access), BY_CTO)).toMatchObject({ versionInUse: 2 });
  });

  it("is listed with what it asks for and why else it waits, until it is reviewed or its tool removed", async () => {
    const { id } = await aTool("<p>one</p>");
    const listed = async () => (await tools.waitingVersions()).filter(({ tool }) => tool.id === id);
    expect(await listed()).toEqual([]);

    await tools.change(id, 1, asking(TASKS), BY_CTO);
    expect(await listed()).toMatchObject([
      { version: 2, madeAt: expect.any(Date), asksFor: ["read-tasks"], waitsFor: [] },
    ]);
    await tools.change(id, 2, asking(TASKS), BY_CTO);
    expect(await listed()).toMatchObject([
      { version: 3, waitsFor: [{ kind: "made-from-waiting", version: 2 }] },
    ]);

    await tools.keepUnused(id, 3);
    expect(await listed()).toEqual([]);
    await tools.useVersion(id, 3, BY_CTO.author);
    expect(await listed()).toHaveLength(1);
    await tools.useReviewed(id, 3, { access: { "read-tasks": "allowed" } }, A_USER);
    expect(await listed()).toEqual([]);

    await tools.change(id, 3, asking({ ...TASKS, "read-ideas": "To list them." }), BY_CTO);
    expect(await listed()).toMatchObject([{ version: 4, asksFor: ["read-ideas"] }]);
    await tools.remove(id, ANN);
    expect(await listed()).toEqual([]);
  });

  it("is given nothing it doesn't ask for, nor a secret by its declaration", async () => {
    const { id } = await aTool("<p>one</p>");
    await tools.change(id, 1, asking(TASKS), BY_CTO);

    await expect(
      tools.useReviewed(id, 2, { access: { "read-ideas": "allowed" } }, A_USER),
    ).rejects.toThrow("Version 2 doesn't ask for this access.");
    expect(await accessOf(id)).toEqual({});
    for (const key of ["read-secrets", "read-sign-ins", "read-users"]) {
      await expect(tools.change(id, 2, asking({ [key]: "Why not." }), BY_CTO)).rejects.toThrow(
        `asks for "${key}", which this Office doesn't know`,
      );
    }
  });
});

async function columnsOf(id: string) {
  const [row] = await app
    .get<Database>(DATABASE)
    .select()
    .from(shelfTools)
    .where(eq(shelfTools.id, id));
  return row!;
}

describe("the Projects of each access row", { timeout: 30_000 }, () => {
  const ASKED = { "read-tasks": "To list.", "read-ideas": "To list.", "reach-home-network": "Tv." };
  const ALLOWED = { "read-tasks": "allowed", "read-ideas": "allowed" } as const;

  async function allowedTool(): Promise<string> {
    const { id } = await tools.create(DETAILS, asking(ASKED), BY_CTO);
    await tools.useReviewed(id, 1, { access: ALLOWED }, A_USER);
    return id;
  }

  it("start with none, are picked apart, and take Office-wide only where a record can be", async () => {
    const id = await allowedTool();
    expect((await tools.get(id)).projects).toEqual({});

    await tools.setProjects(id, ["read-tasks", "read-ideas"], EVERYWHERE, A_USER);
    expect((await tools.get(id)).projects).toEqual({
      "read-tasks": { projects: null, officeWide: false },
      "read-ideas": EVERYWHERE,
    });
    await tools.setProjects(id, ["read-tasks"], inProjects("shown"), A_USER);
    expect((await tools.get(id)).projects).toEqual({
      "read-tasks": inProjects("shown"),
      "read-ideas": EVERYWHERE,
    });
  });

  it("are refused for a row that is Off or is about no Project", async () => {
    const { id } = await tools.create(DETAILS, asking(ASKED), BY_CTO);
    await tools.useReviewed(id, 1, { access: { "reach-home-network": "allowed" } }, A_USER);

    await expect(tools.setProjects(id, ["read-tasks"], EVERYWHERE, A_USER)).rejects.toThrow(
      "is Off",
    );
    await expect(tools.setProjects(id, ["reach-home-network"], EVERYWHERE, A_USER)).rejects.toThrow(
      "Projects aren't picked",
    );
  });

  it("go with the access, so a row allowed again starts with none", async () => {
    const id = await allowedTool();
    await tools.setProjects(id, ["read-tasks", "read-ideas"], EVERYWHERE, A_USER);
    await tools.takeBackAccess(id, "read-tasks");
    await tools.giveAccess(id, 1, "read-tasks", "allowed", A_USER);
    expect((await tools.get(id)).projects).toEqual({ "read-ideas": EVERYWHERE });

    // A version that asks for less takes the rest away, its Projects too.
    await tools.change(id, 1, asking({ "read-tasks": "To list." }), BY_CTO);
    expect((await tools.get(id)).projects).toEqual({});
  });

  it("are the one choice of before on every row of a tool the release before saved", async () => {
    const id = await allowedTool();
    const saved = async (projects: string[] | null) => {
      await app
        .get<Database>(DATABASE)
        .update(shelfTools)
        .set({ projects, rowProjects: null })
        .where(eq(shelfTools.id, id));
      return (await tools.get(id)).projects;
    };

    expect(await saved(null)).toEqual({
      "read-tasks": { projects: null, officeWide: false },
      "read-ideas": EVERYWHERE,
    });
    expect(await saved(["shown"])).toEqual({
      "read-tasks": inProjects("shown"),
      "read-ideas": inProjects("shown"),
    });
    // What was one choice for the rows of then isn't one for a row allowed later.
    await tools.takeBackAccess(id, "read-ideas");
    await tools.giveAccess(id, 1, "read-ideas", "allowed", A_USER);
    expect((await tools.get(id)).projects).toEqual({ "read-tasks": inProjects("shown") });
  });

  it("are saved for the release before as the most every row has, and yield to what it changes", async () => {
    const id = await allowedTool();
    // An empty list would fail that release's whole shelf.
    expect((await columnsOf(id)).projects).toEqual(["no-project"]);
    await tools.setProjects(id, ["read-tasks", "read-ideas"], EVERYWHERE, A_USER);
    expect((await columnsOf(id)).projects).toBeNull();
    await tools.setProjects(id, ["read-ideas"], { projects: null, officeWide: false }, A_USER);
    expect((await columnsOf(id)).projects).toEqual(["shown", "outside"]);
    await tools.setProjects(id, ["read-tasks"], inProjects("shown"), A_USER);
    expect((await columnsOf(id)).projects).toEqual(["shown"]);

    await app
      .get<Database>(DATABASE)
      .update(shelfTools)
      .set({ projects: ["outside"] })
      .where(eq(shelfTools.id, id));
    expect((await tools.get(id)).projects).toEqual({
      "read-tasks": inProjects("outside"),
      "read-ideas": inProjects("outside"),
    });
  });
});

describe("the Installed apps of an access", () => {
  const LOGS = { "read-installed-app-logs": "To find errors." };
  const [ONE, OTHER] = [
    "50000000-0000-4000-8000-000000000001",
    "50000000-0000-4000-8000-000000000002",
  ];

  function askingLogs(access: Record<string, string> = LOGS): VersionChange {
    const declaration = { format: 1, page: "index.html", access, sites: {} };
    const write = [
      { path: "tool.json", text: JSON.stringify(declaration) },
      { path: "index.html", text: "<p>Hi</p>" },
    ];
    return { changed: "Reads the logs.", files: { write, edit: [], remove: [] } };
  }

  it("start with none, tell which tools read an app, and go with the access", async () => {
    const { id } = await tools.create(DETAILS, askingLogs(), BY_CTO);
    await expect(
      tools.setInstalledApps(id, "read-installed-app-logs", [ONE], A_USER),
    ).rejects.toThrow("is Off");
    await tools.useReviewed(id, 1, { access: { "read-installed-app-logs": "allowed" } }, A_USER);
    expect((await tools.get(id)).installedApps).toEqual({});
    expect(await tools.readingApp(ONE)).toEqual([]);

    await tools.setInstalledApps(id, "read-installed-app-logs", [ONE, ONE], A_USER);
    expect((await tools.get(id)).installedApps).toEqual({ "read-installed-app-logs": [ONE] });
    expect(await tools.readingApp(ONE)).toMatchObject([
      { tool: { id }, readings: { status: false, logs: true } },
    ]);
    expect(await tools.readingApp(OTHER)).toEqual([]);

    await tools.takeBackAccess(id, "read-installed-app-logs");
    expect((await tools.get(id)).installedApps).toEqual({});
    expect(await tools.readingApp(ONE)).toEqual([]);
  });

  it("are picked on the review, and never for a row about Projects", async () => {
    const { id } = await tools.create(DETAILS, askingLogs(), BY_CTO);
    const access = { "read-installed-app-logs": "allowed" } as const;
    await expect(
      tools.useReviewed(
        id,
        1,
        { access, projects: { "read-installed-app-logs": EVERYWHERE } },
        A_USER,
      ),
    ).rejects.toThrow("Projects aren't picked");
    await tools.useReviewed(
      id,
      1,
      {
        access,
        installedApps: { "read-installed-app-logs": [ONE] },
      },
      A_USER,
    );
    expect((await tools.get(id)).installedApps).toEqual({ "read-installed-app-logs": [ONE] });
    await expect(tools.setInstalledApps(id, "read-tasks", [ONE], A_USER)).rejects.toThrow(
      "Installed apps aren't picked",
    );
  });

  it("leave a version waiting when its maker may not read one of them", async () => {
    const { id } = await tools.create(DETAILS, askingLogs(), BY_CTO);
    await tools.useReviewed(
      id,
      1,
      {
        access: { "read-installed-app-logs": "allowed" },
        installedApps: { "read-installed-app-logs": [ONE] },
      },
      A_USER,
    );
    const closedApps = { status: [], logs: [ONE] };
    const changed = await tools.change(id, 1, askingLogs(), {
      ...BY_CTO,
      rights: { ...BY_CTO.rights, closedApps },
    });
    expect(changed).toMatchObject({ versionInUse: 1, waitingVersion: 2 });
  });
});

describe("the people of an access and the daily token limit", { timeout: 30_000 }, () => {
  const KEY = "ask-people";
  const NO_LIMIT = "Set a daily token limit first.";

  function askingPeople(access: Record<string, string> = { [KEY]: "To sum up." }): VersionChange {
    const declaration = { format: 1, page: "index.html", access, sites: {} };
    return {
      changed: "Asks people.",
      files: writes({ "tool.json": JSON.stringify(declaration), "index.html": "<p>Hi</p>" }),
    };
  }

  it("are set on the review, which is refused without a limit, and go with the access", async () => {
    const { id, versionInUse } = await tools.create(DETAILS, askingPeople(), BY_CTO);
    expect(versionInUse).toBeNull();
    const access = { [KEY]: "asked" } as const;
    const people = { [KEY]: ["cto"] };
    await expect(tools.useReviewed(id, 1, { access, people }, A_USER)).rejects.toThrow(NO_LIMIT);
    await expect(
      tools.useReviewed(
        id,
        1,
        { access, people: { [KEY]: ["caretaker"] }, tokenLimit: 50_000 },
        A_USER,
      ),
    ).rejects.toThrow("A tool can't ask");
    await tools.useReviewed(id, 1, { access, people, tokenLimit: 50_000 }, A_USER);
    expect(await tools.get(id)).toMatchObject({ access, people, tokenLimit: 50_000 });

    await tools.takeBackAccess(id, KEY);
    expect(await tools.get(id)).toMatchObject({ access: {}, people: {}, tokenLimit: 50_000 });
    await tools.giveAccess(id, 1, KEY, "allowed", A_USER);
    expect((await tools.get(id)).people).toEqual({});

    await tools.remove(id, ANN);
    await tools.restore(id);
    expect(await tools.get(id)).toMatchObject({ access: {}, people: {}, tokenLimit: null });
  });

  it("are changed later, by people a tool may ask, and the access waits for a limit", async () => {
    const { id } = await tools.create(DETAILS, askingPeople(), BY_CTO);
    await tools.useReviewed(id, 1, { access: { [KEY]: "off" } }, A_USER);
    await expect(tools.setPeople(id, KEY, ["cto"], A_USER)).rejects.toThrow("is Off");
    await expect(tools.giveAccess(id, 1, KEY, "asked", A_USER)).rejects.toThrow(NO_LIMIT);
    await tools.giveAccess(id, 1, KEY, "asked", A_USER, 20_000);
    await tools.setTokenLimit(id, 30_000);

    await expect(tools.setPeople(id, KEY, ["cto", "caretaker"], A_USER)).rejects.toThrow(
      'A tool can\'t ask "caretaker".',
    );
    await expect(tools.setPeople(id, "read-tasks", ["cto"], A_USER)).rejects.toThrow(
      "People aren't picked",
    );
    await tools.setPeople(id, KEY, ["developer"], A_USER);
    expect(await tools.get(id)).toMatchObject({
      access: { [KEY]: "asked" },
      people: { [KEY]: ["developer"] },
      tokenLimit: 30_000,
    });
  });

  it("keep a person picked before who can't be asked now, and take no new one", async () => {
    const { id } = await tools.create(DETAILS, askingPeople(), BY_CTO);
    const limits = { tokenLimit: 50_000, access: { [KEY]: "asked" } } as const;
    await tools.useReviewed(id, 1, { ...limits, people: { [KEY]: ["cto"] } }, A_USER);
    const everyone = officePeople.people;
    officePeople.people = everyone.filter(({ roleKey }) => roleKey !== "cto");

    await tools.setPeople(id, KEY, ["cto", "developer"], A_USER);
    expect((await tools.get(id)).people).toEqual({ [KEY]: ["cto", "developer"] });
    await tools.setPeople(id, KEY, ["developer"], A_USER);
    await expect(tools.setPeople(id, KEY, ["cto", "developer"], A_USER)).rejects.toThrow(
      'A tool can\'t ask "cto".',
    );
    officePeople.people = everyone;
  });

  it("lose the people, not the limit, with a version that asks nobody", async () => {
    const { id } = await tools.create(DETAILS, askingPeople(), BY_CTO);
    await tools.useReviewed(
      id,
      1,
      {
        access: { [KEY]: "allowed" },
        people: { [KEY]: ["cto"] },
        tokenLimit: 50_000,
      },
      A_USER,
    );
    await tools.change(id, 1, askingPeople({}), BY_CTO);
    expect(await tools.get(id)).toMatchObject({
      versionInUse: 2,
      access: {},
      people: {},
      tokenLimit: 50_000,
    });
  });
});

describe("a tool the release before put in use without its sites", { timeout: 30_000 }, () => {
  it("is held to them as The Office starts, and one that names none reaches any", async () => {
    const naming = await namingSites({ "a.example": "Prices." });
    const open = await namingSites(undefined);
    const rows = app.get<Database>(DATABASE);
    await rows.update(shelfTools).set({ sites: null }).where(eq(shelfTools.id, naming.id));

    await tools.onModuleInit();

    expect((await tools.get(naming.id)).sites).toEqual(["a.example"]);
    expect((await tools.get(open.id)).sites).toBeNull();
  });
});

/** A tool that reads Ideas and Tasks, whose version 1 waits. */
async function readingIdeas() {
  const { id } = await tools.create(
    DETAILS,
    {
      changed: "Reads Ideas.",
      files: writes({
        "tool.json": JSON.stringify({
          format: 1,
          page: "index.html",
          access: { "read-ideas": "To list them.", "read-tasks": "To count them." },
        }),
        "index.html": "<p></p>",
      }),
    },
    BY_CTO,
  );
  return id;
}

describe("who gave a tool its access", { timeout: 30_000 }, () => {
  const BOB = { kind: "user", user: { userId: "user-bob", name: "Bob Ray" } } as const;

  it("is who last widened each row, goes with it, and is in the record", async () => {
    const id = await readingIdeas();
    await tools.useReviewed(
      id,
      1,
      {
        access: { "read-ideas": "allowed", "read-tasks": "allowed" },
        projects: { "read-ideas": inProjects("one", "two") },
      },
      A_USER,
    );
    await tools.setProjects(id, ["read-tasks"], inProjects("one"), BOB);
    await tools.setProjects(id, ["read-ideas"], inProjects("one"), BOB);

    expect((await tools.get(id)).accessGivers).toEqual({
      "read-ideas": { by: A_USER, at: expect.any(Date) },
      "read-tasks": { by: BOB, at: expect.any(Date) },
    });
    await tools.takeBackAccess(id, "read-ideas");
    expect(Object.keys((await tools.get(id)).accessGivers)).toEqual(["read-tasks"]);

    const kept = await app
      .get<Database>(DATABASE)
      .select()
      .from(shelfToolAccessGiven)
      .where(eq(shelfToolAccessGiven.toolId, id));
    expect(
      kept.map(({ by, allowedVersion, rows }) => [by, allowedVersion, rows.map(({ key }) => key)]),
    ).toEqual(
      // Narrowing Read Ideas gave nothing, so it has no entry.
      expect.arrayContaining([
        [A_USER, true, ["read-tasks", "read-ideas"]],
        [BOB, false, ["read-tasks"]],
      ]),
    );
    expect(kept).toHaveLength(2);
  });

  it("is kept on the version they allowed, for the changes after it", async () => {
    const id = await readingIdeas();
    await tools.useReviewed(id, 1, { access: {} }, BOB);
    let allowed: unknown;
    await app.get(ShelfToolRepository).update(id, ({ tool, versions }) => {
      allowed = versions.get(1)?.allowed?.by;
      return { tool };
    });
    expect(allowed).toEqual(BOB);
  });
});

const row = (key: AccessKey, more: Partial<RowToGive> = {}): RowToGive => ({
  key,
  setting: "allowed",
  projects: [],
  installedApps: [],
  ...more,
});
const giving = (...rows: RowToGive[]) => ({ rows, sites: [] });
const declaringAsked = (declared: object) => ({
  changed: "Asks.",
  files: writes({
    "tool.json": JSON.stringify({ format: 1, page: "index.html", ...declared }),
    "index.html": "<p></p>",
  }),
});
const refusal = async (given: Promise<unknown>): Promise<string> => {
  const error: unknown = await given.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  if (!(error instanceof ShelfToolRefused)) throw new Error("It wasn't refused.");
  return error.reasons.join(" ");
};

const sitesInRecord = async (id: string) => {
  const kept = await app
    .get<Database>(DATABASE)
    .select()
    .from(shelfToolAccessGiven)
    .where(eq(shelfToolAccessGiven.toolId, id));
  return kept.map(({ sites }) => sites);
};

const asksFor = async (id: string) =>
  (await tools.waitingVersions()).find(({ tool }) => tool.id === id)?.asksFor;

describe("a person who gives access", { timeout: 30_000 }, () => {
  const { rights } = BY_CTO;
  const asked = { ...ANN.user };
  const PLANNER = {
    author: { kind: "person", roleKey: "planner", askedBy: asked },
    rights,
  } as const;
  const waiting = async (declared: object) =>
    (await tools.create(DETAILS, declaringAsked({ sites: {}, ...declared }), BY_CTO)).id;

  it("puts a waiting version in use with the rows and Projects they name, the rest Off", async () => {
    const id = await waiting({ access: { "read-tasks": "Tasks.", "read-ideas": "Ideas." } });

    const tool = await tools.giveAsPerson(
      id,
      1,
      giving(row("read-tasks", { projects: ["one"] })),
      PLANNER,
    );

    expect(tool).toMatchObject({ versionInUse: 1, waitingVersion: null });
    expect(tool.access).toEqual({ "read-tasks": "allowed" });
    expect(tool.projects).toEqual({ "read-tasks": inProjects("one") });
    expect(tool.accessGivers["read-tasks"]?.by).toEqual(PLANNER.author);
  });

  it("lets a first version reach only the sites they name, which the record keeps", async () => {
    const sites = { "a.example": "Prices.", "b.example": "News." };

    const one = await waiting({ sites, access: { "open-records": "Links." } });
    const given = { rows: [], sites: ["a.example"] };
    expect((await tools.giveAsPerson(one, 1, given, PLANNER)).sites).toEqual(["a.example"]);
    expect(await sitesInRecord(one)).toEqual([["a.example"]]);

    const none = await waiting({ sites, access: { "open-records": "Links." } });
    expect((await tools.giveAsPerson(none, 1, giving(), PLANNER)).sites).toEqual([]);
    expect(await sitesInRecord(none)).toEqual([[]]);
  });

  it("widens the version in use, and never narrows it", async () => {
    const id = await waiting({ access: { "read-tasks": "Tasks.", "create-tasks": "Tasks." } });
    await tools.useReviewed(
      id,
      1,
      { access: { "create-tasks": "allowed" }, projects: { "create-tasks": inProjects("one") } },
      A_USER,
    );

    const tool = await tools.giveAsPerson(
      id,
      1,
      giving(row("create-tasks", { setting: "asked", projects: ["two"] })),
      PLANNER,
    );

    expect(tool.access).toEqual({ "create-tasks": "allowed" });
    expect(tool.projects).toEqual({ "create-tasks": inProjects("one", "two") });
    expect(await refusal(tools.giveAsPerson(id, 1, giving(row("read-tasks")), PLANNER))).toContain(
      "Name the Projects",
    );
  });

  it("never gives to their own version, nor to one built on it until a user allowed one", async () => {
    const access = { access: { "read-tasks": "Tasks." } };
    const id = await waiting(access);
    const tasks = giving(row("read-tasks", { projects: ["one"] }));
    expect(await refusal(tools.giveAsPerson(id, 1, tasks, BY_CTO))).toContain("You made version 1");

    await tools.change(id, 1, declaringAsked({ sites: {}, ...access }), {
      ...PLANNER,
      threadId: null,
    });
    expect(await refusal(tools.giveAsPerson(id, 2, tasks, BY_CTO))).toContain(
      "built on version 1, which you made",
    );

    await tools.useReviewed(id, 2, { access: {} }, A_USER);
    const tool = await tools.giveAsPerson(id, 2, tasks, BY_CTO);
    expect(tool.access).toEqual({ "read-tasks": "allowed" });
  });

  it("leaves a version that needs what only a user gives to them, whole", async () => {
    const tasks = giving(row("read-tasks", { projects: ["one"] }));
    for (const [key, title] of [
      ["read-stats", "Stats"],
      ["ask-people", "Ask"],
      ["start-tasks", "Start"],
      ["reach-home-network", "home network"],
    ] as const) {
      const id = await waiting({ access: { "read-tasks": "Tasks.", [key]: "Why." } });
      const words = await refusal(tools.giveAsPerson(id, 1, tasks, PLANNER));
      expect(words).toContain("only the user gives");
      expect(words).toContain(title);
      expect((await tools.get(id)).versionInUse).toBeNull();
    }
  });

  it("gives only what their own card allows, for the setting they give", async () => {
    const files = { setting: "read-and-write", why: "Reports." };
    const id = await waiting({ access: { "own-folder": files, "create-tasks": "Tasks." } });
    const readsOnly = {
      ...PLANNER,
      rights: { ...rights, writeFiles: false, createTasks: false },
    };
    const folder = (setting: RowToGive["setting"]) => giving(row("own-folder", { setting }));

    expect(await refusal(tools.giveAsPerson(id, 1, folder("read-and-write"), readsOnly))).toContain(
      "by your Role card",
    );
    expect(
      await refusal(
        tools.giveAsPerson(id, 1, giving(row("create-tasks", { projects: ["one"] })), readsOnly),
      ),
    ).toContain("You may not create Tasks yourself");
    const tool = await tools.giveAsPerson(id, 1, folder("read-only"), readsOnly);
    expect(tool.access).toEqual({ "own-folder": "read-only" });
    expect(
      await refusal(
        tools.giveAsPerson(id, 1, folder("read-only"), {
          ...PLANNER,
          rights: { ...rights, web: false },
        }),
      ),
    ).toContain("reach the internet");
  });

  describe("and makes the next version themselves", () => {
    const BY_PLANNER = { ...PLANNER, threadId: null };
    const READS = { sites: {}, access: { "read-tasks": "Tasks." } };
    const tasks = giving(row("read-tasks", { projects: ["one"] }));

    it("waits with what they gave, until a user allowed it with a version", async () => {
      const id = await waiting(READS);
      await tools.giveAsPerson(id, 1, tasks, PLANNER);

      expect(await tools.change(id, 1, declaringAsked(READS), BY_PLANNER)).toMatchObject({
        versionInUse: 1,
        waitingVersion: 2,
        access: { "read-tasks": "allowed" },
      });
      expect(await asksFor(id)).toEqual(["read-tasks"]);

      const reviewed = await tools.useReviewed(
        id,
        2,
        { access: { "read-tasks": "allowed" } },
        A_USER,
      );
      expect(reviewed).toMatchObject({ versionInUse: 2, access: { "read-tasks": "allowed" } });
      expect(reviewed.accessGivers["read-tasks"]?.by).toEqual(A_USER);
      expect(await tools.change(id, 2, declaringAsked(READS), BY_PLANNER)).toMatchObject({
        versionInUse: 3,
        waitingVersion: null,
      });
    });

    it("goes on waiting when they give it to the version in use and then use their own", async () => {
      const id = await waiting({});
      await tools.change(id, 1, declaringAsked(READS), BY_CTO);
      await tools.useReviewed(id, 2, { access: {} }, A_USER);
      await tools.change(id, 2, declaringAsked(READS), BY_PLANNER);
      await tools.giveAsPerson(id, 2, tasks, PLANNER);

      expect(await tools.useVersion(id, 3, PLANNER.author)).toMatchObject({
        versionInUse: 2,
        waitingVersion: 3,
      });
      expect(await asksFor(id)).toEqual(["read-tasks"]);
    });

    it("lets another's version through, but not one of their own built on it", async () => {
      const id = await waiting(READS);
      await tools.giveAsPerson(id, 1, tasks, PLANNER);

      expect(await tools.change(id, 1, declaringAsked(READS), BY_CTO)).toMatchObject({
        versionInUse: 2,
        waitingVersion: null,
      });
      expect(await tools.change(id, 2, declaringAsked(READS), BY_PLANNER)).toMatchObject({
        versionInUse: 2,
        waitingVersion: 3,
      });
    });

    it("runs without what they gave when a user uses it without it", async () => {
      const id = await waiting(READS);
      await tools.giveAsPerson(id, 1, tasks, PLANNER);
      await tools.change(id, 1, declaringAsked(READS), BY_PLANNER);

      expect(await tools.useReviewed(id, 2, { access: {} }, A_USER)).toMatchObject({
        versionInUse: 2,
        access: {},
        projects: {},
        accessGivers: {},
      });
    });

    it("waits for the sites they gave as well", async () => {
      const declared = { ...READS, sites: { "a.example": "Prices." } };
      const id = await waiting(declared);
      await tools.giveAsPerson(id, 1, { ...tasks, sites: ["a.example"] }, PLANNER);
      await tools.giveAccess(id, 1, "read-tasks", "allowed", A_USER);

      await tools.change(id, 1, declaringAsked(declared), BY_PLANNER);
      const [version] = (await tools.waitingVersions()).filter(({ tool }) => tool.id === id);
      expect(version?.asksForSites).toEqual(["a.example"]);

      const { siteGivers, sites } = await tools.useReviewed(
        id,
        2,
        { access: {}, sites: ["a.example"] },
        A_USER,
      );
      expect(sites).toEqual(["a.example"]);
      expect(siteGivers["a.example"]?.by).toEqual(A_USER);
    });
  });
});
