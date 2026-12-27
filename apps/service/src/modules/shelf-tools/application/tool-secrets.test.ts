import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../test/test-database.js";
import { EventsModule } from "../../../platform/events/events.module.js";
import type { ManualSchedule } from "../../../platform/schedule/schedule.fixtures.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { ScheduleModule } from "../../../platform/schedule/schedule.module.js";
import { PostgresBackgroundRepository } from "../adapters/postgres/postgres-background-repository.js";
import { PostgresRefusedSitesRepository } from "../adapters/postgres/postgres-refused-sites-repository.js";
import { PostgresSavedDataRepository } from "../adapters/postgres/postgres-saved-data-repository.js";
import { PostgresShelfToolRepository } from "../adapters/postgres/postgres-shelf-tool-repository.js";
import { PostgresToolCreatesRepository } from "../adapters/postgres/postgres-tool-creates-repository.js";
import { PostgresToolNotificationsRepository } from "../adapters/postgres/postgres-tool-notifications-repository.js";
import type { ToolCall } from "../domain/tool-call.js";
import { BackgroundRepository } from "../ports/background-repository.js";
import { Internet } from "../ports/internet.js";
import { OfficeAlarm } from "../ports/office-alarm.js";
import { RefusedSitesRepository } from "../ports/refused-sites-repository.js";
import { SavedDataRepository } from "../ports/saved-data-repository.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import { ToolCreatesRepository } from "../ports/tool-creates-repository.js";
import { ToolNotificationsRepository } from "../ports/tool-notifications-repository.js";
import {
  A_USER,
  EchoingInternet,
  officeRecordStandIns,
  SwitchedAlarm,
  TOOL_QUESTIONS_PROVIDERS,
  TOOL_SECRETS_PROVIDERS,
} from "../shelf-tools.fixtures.js";
import { toolFilesProviders } from "../tool-files.fixtures.js";
import { InstalledAppReads } from "./installed-app-reads.js";
import { OfficeReads } from "./office-reads.js";
import { RefusedSites } from "./refused-sites.js";
import { RepositoryReads } from "./repository-reads.js";
import { RunOffice } from "./run-office.js";
import { ShelfTools } from "./shelf-tools.js";
import { ThreadAndAttachmentReads } from "./thread-and-attachment-reads.js";
import { ToldCauses } from "./told-causes.js";
import { ToolCalls } from "./tool-calls.js";
import { ToolCreates } from "./tool-creates.js";
import { ToolNotifications } from "./tool-notifications.js";
import { ACCESS_GIVEN_SWEEP, ToolRecord } from "./tool-record.js";
import { SECRET_USES_SWEEP, ToolSecrets } from "./tool-secrets.js";

const ANN = { userId: "f1b7a0de-3c0a-4d57-9a55-0f6c4f7f0c01", name: "Ann" };
const BY_CTO = {
  author: { kind: "person", roleKey: "cto" },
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
const PAGE = "7a4c5a0e-1b0c-4a53-9d0f-0c7c3f1f2a11";
const DAY_MS = 24 * 60 * 60 * 1000;
const KEY = {
  site: "api.example.com",
  header: "Authorization",
  before: "Bearer ",
  why: "To read your prices.",
};
const VALUE = "s3cret-of-the-prices";

const internet = new EchoingInternet();
let app: INestApplication;
let database: FreshTestDatabase;
let tools: ShelfTools;
let calls: ToolCalls;
let secrets: ToolSecrets;
let record: ToolRecord;
let schedule: ManualSchedule;

beforeAll(async () => {
  database = await freshTestDatabase();
  ({ app } = await startTestApplication({
    database: { url: database.url },
    imports: [EventsModule, ScheduleModule],
    providers: [
      { provide: ShelfToolRepository, useClass: PostgresShelfToolRepository },
      { provide: SavedDataRepository, useClass: PostgresSavedDataRepository },
      { provide: ToolCreatesRepository, useClass: PostgresToolCreatesRepository },
      { provide: RefusedSitesRepository, useClass: PostgresRefusedSitesRepository },
      { provide: ToolNotificationsRepository, useClass: PostgresToolNotificationsRepository },
      { provide: BackgroundRepository, useClass: PostgresBackgroundRepository },
      { provide: Internet, useValue: internet },
      { provide: OfficeAlarm, useValue: new SwitchedAlarm() },
      ...TOOL_SECRETS_PROVIDERS,
      ...TOOL_QUESTIONS_PROVIDERS,
      ...officeRecordStandIns(),
      ...toolFilesProviders(),
      OfficeReads,
      InstalledAppReads,
      RepositoryReads,
      ThreadAndAttachmentReads,
      ShelfTools,
      ToldCauses,
      RefusedSites,
      ToolNotifications,
      ToolCalls,
      ToolCreates,
      ToolRecord,
    ],
  }));
  tools = app.get(ShelfTools);
  calls = app.get(ToolCalls);
  secrets = app.get(ToolSecrets);
  record = app.get(ToolRecord);
  schedule = app.get(Schedule);
}, 60_000);

afterAll(async () => {
  await app.close();
  await database.drop();
});

function naming(named: object = { "Prices key": KEY }) {
  const declaration = {
    format: 1,
    page: "index.html",
    sites: { "api.example.com": "The prices.", "other.example.com": "More." },
    secrets: named,
  };
  return {
    changed: "Names its secrets.",
    files: {
      write: [
        { path: "tool.json", text: JSON.stringify(declaration) },
        { path: "index.html", text: "<p>Prices</p>" },
      ],
      edit: [],
      remove: [],
    },
  };
}

/** A tool with version 1 in use, which names "Prices key". */
async function aTool(): Promise<string> {
  const details = { name: "Prices", whatItDoes: "Says it.", icon: "receipt", colour: "green" };
  const { id } = await tools.create(details, naming(), BY_CTO);
  return id;
}

async function aToolWithItsSecret(): Promise<string> {
  const id = await aTool();
  await tools.setSecret(id, 1, { name: "Prices key", value: VALUE }, ANN);
  return id;
}

function fetching(secret: string): ToolCall {
  const address = "https://api.example.com/prices";
  return { call: "fetch", request: { address, method: "GET", headers: [], body: null }, secret };
}

function call(toolId: string, secret = "Prices key"): Promise<unknown> {
  return calls.answer({ toolId, version: 1, page: PAGE, openedBy: ANN }, fetching(secret));
}

async function waitsForOf(toolId: string, version: number) {
  return (await tools.versions(toolId)).find(({ number }) => number === version)?.waitsFor;
}

const SECRETS_LACK = [{ kind: "maker-lacks", lacks: ["secrets"] }];

describe("a tool's secret", { timeout: 30_000 }, () => {
  it("is refused while it isn't set, and one the version doesn't name", async () => {
    const id = await aTool();
    await expect(call(id)).rejects.toMatchObject({ code: "secret-not-set" });
    await expect(call(id, "constructor")).rejects.toMatchObject({ code: "wrong-call" });
    await expect(tools.setSecret(id, 1, { name: "Other", value: VALUE }, ANN)).rejects.toThrow(
      "Version 1 names no secret Other.",
    );
    await expect(tools.setSecret(id, 2, { name: "Prices key", value: VALUE }, ANN)).rejects.toThrow(
      "Version 1 is in use now",
    );
    await expect(
      tools.setSecret(id, 1, { name: "Prices key", value: "two\nlines" }, ANN),
    ).rejects.toThrow("A secret is one line.");
  });

  it("goes with a request that names it, and is told as set without its value", async () => {
    const id = await aToolWithItsSecret();
    await call(id);
    expect(internet.sent.at(-1)?.rules.secret).toEqual({
      name: "Prices key",
      site: KEY.site,
      header: KEY.header,
      before: KEY.before,
      value: VALUE,
    });
    await calls.answer({ toolId: id, version: 1, page: PAGE, openedBy: ANN }, {
      ...fetching("Prices key"),
      secret: undefined,
    } as ToolCall);
    expect(internet.sent.at(-1)?.rules).toMatchObject({
      secret: undefined,
      secretsSet: [{ name: "Prices key", value: VALUE }],
    });
    const set = await secrets.set(id);
    expect(set).toMatchObject([{ name: "Prices key", site: KEY.site, setBy: ANN }]);
    expect(JSON.stringify([set, await tools.get(id), await tools.versions(id)])).not.toContain(
      VALUE,
    );

    await tools.setSecret(id, 1, { name: "Prices key", value: "another" }, ANN);
    await call(id);
    expect(internet.sent.at(-1)?.rules.secret?.value).toBe("another");
    await tools.removeSecret(id, "Prices key");
    await expect(call(id)).rejects.toMatchObject({ code: "secret-not-set" });
  });

  it("is in the record by its name and site, each hour's uses in one entry", async () => {
    const id = await aToolWithItsSecret();
    await call(id);
    await call(id);
    const { entries } = await record.page(id, undefined);
    expect(entries).toMatchObject([
      {
        kind: "secret",
        use: { name: "Prices key", site: KEY.site, version: 1, openedBy: ANN, times: 2 },
      },
    ]);
    expect(JSON.stringify(entries)).not.toContain(VALUE);

    schedule.setTime(new Date(schedule.now().getTime() + 91 * DAY_MS));
    await schedule.runDaily(SECRET_USES_SWEEP);
    expect((await record.page(id, undefined)).entries).toEqual([]);
    schedule.followSystemTime();
  });

  it("is counted by a background run among its own work", async () => {
    const id = await aToolWithItsSecret();
    const run = new RunOffice(calls, { toolId: id, version: 1, page: PAGE, openedBy: null });
    await run.answer(fetching("Prices key"));
    await run.answer(fetching("Prices key"));
    expect(run.work.secrets).toEqual([{ name: "Prices key", site: KEY.site, requests: 2 }]);
    expect((await record.page(id, undefined)).entries).toEqual([]);
  });

  it("has every version a person makes or goes back to wait while it is set", async () => {
    const id = await aToolWithItsSecret();
    expect(await tools.change(id, 1, naming(), BY_CTO)).toMatchObject({
      versionInUse: 1,
      waitingVersion: 2,
    });
    expect(await waitsForOf(id, 2)).toEqual(SECRETS_LACK);
    await tools.useReviewed(id, 2, { access: {} }, A_USER);
    expect(await tools.useVersion(id, 1, BY_CTO.author)).toMatchObject({
      versionInUse: 2,
      waitingVersion: 1,
    });
    expect(await waitsForOf(id, 1)).toEqual(SECRETS_LACK);

    // With none set any more, there is nothing to look after.
    await tools.removeSecret(id, "Prices key");
    expect(await tools.useVersion(id, 1, BY_CTO.author)).toMatchObject({ versionInUse: 1 });
  });

  it("stays with a version that uses it the same way", async () => {
    const id = await aToolWithItsSecret();
    await tools.change(id, 1, naming({ "Prices key": { ...KEY, why: "Better words." } }), BY_CTO);
    await tools.useReviewed(id, 2, { access: {} }, A_USER);
    expect(await secrets.set(id)).toHaveLength(1);
  });

  it.each([
    ["site", { "Prices key": { ...KEY, site: "other.example.com" } }],
    ["header", { "Prices key": { ...KEY, header: "X-Key" } }],
    ["name", { "Another key": KEY }],
  ])("is asked for again by a version that changes its %s, once in use", async (_what, named) => {
    const id = await aToolWithItsSecret();
    await tools.change(id, 1, naming(named), BY_CTO);
    expect(await secrets.set(id)).toHaveLength(1);
    await tools.useReviewed(id, 2, { access: {} }, A_USER);
    expect(await secrets.set(id)).toEqual([]);
    await expect(call(id, Object.keys(named)[0])).rejects.toMatchObject({ code: "secret-not-set" });
  });

  it("is deleted as the tool is removed, so a restored one asks again", async () => {
    const id = await aToolWithItsSecret();
    await tools.remove(id, BY_CTO.author);
    expect(await secrets.set(id)).toEqual([]);
    await tools.restore(id);
    await expect(call(id)).rejects.toMatchObject({ code: "secret-not-set" });
  });
});

describe("the access given, in the record", { timeout: 30_000 }, () => {
  it("names who gave what, and goes after 90 days", async () => {
    const { id } = await tools.create(
      { name: "Radar", whatItDoes: "Watches.", icon: "radar", colour: "blue" },
      {
        changed: "The first version.",
        files: {
          write: [
            {
              path: "tool.json",
              text: '{"format":1,"page":"index.html","sites":{},"access":{"read-tasks":"Tasks."}}',
            },
            { path: "index.html", text: "<p></p>" },
          ],
          edit: [],
          remove: [],
        },
      },
      BY_CTO,
    );
    await tools.useReviewed(id, 1, { access: { "read-tasks": "allowed" } }, A_USER);

    const { entries } = await record.page(id, undefined);
    expect(entries).toMatchObject([
      {
        kind: "access",
        given: { by: A_USER, version: 1, allowedVersion: true, rows: [{ key: "read-tasks" }] },
      },
    ]);

    schedule.setTime(new Date(schedule.now().getTime() + 91 * DAY_MS));
    await schedule.runDaily(ACCESS_GIVEN_SWEEP);
    expect((await record.page(id, undefined)).entries).toEqual([]);
    schedule.followSystemTime();
  });
});
