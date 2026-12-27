import type { INestApplication } from "@nestjs/common";
import {
  SHELF_TOOL_DATA_MAX_BYTES,
  SHELF_TOOL_DATA_MAX_VALUES,
  SHELF_TOOL_ADDRESS_MAX_LENGTH,
  SHELF_TOOL_FILE_CALL_MAX_BYTES,
  SHELF_TOOL_NOTIFICATION_MAX_LENGTH,
  SHELF_TOOL_NOTIFICATIONS_A_DAY,
  SHELF_TOOL_SCHEDULE_EVERY_MINUTES,
  SHELF_TOOL_SCHEDULE_MINUTES_APART,
  SHELF_TOOL_OTHER_SITES,
  SHELF_TOOL_VALUE_MAX_BYTES,
  SHELF_TOOL_VALUE_NAME_MAX_LENGTH,
} from "@the-office/contracts";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { startTestApplication } from "../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../test/test-database.js";
import { EventsModule } from "../../../platform/events/events.module.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import type { ManualSchedule } from "../../../platform/schedule/schedule.fixtures.js";
import { ScheduleModule } from "../../../platform/schedule/schedule.module.js";
import { PostgresBackgroundRepository } from "../adapters/postgres/postgres-background-repository.js";
import { PostgresRefusedSitesRepository } from "../adapters/postgres/postgres-refused-sites-repository.js";
import { PostgresSavedDataRepository } from "../adapters/postgres/postgres-saved-data-repository.js";
import { PostgresShelfToolRepository } from "../adapters/postgres/postgres-shelf-tool-repository.js";
import { PostgresToolCreatesRepository } from "../adapters/postgres/postgres-tool-creates-repository.js";
import { REQUESTS_A_MINUTE } from "../domain/internet-limits.js";
import {
  DATA_BYTES,
  DATA_VALUES,
  KEPT_COPIES,
  VALUE_BYTES,
  VALUE_NAME_LENGTH,
} from "../domain/saved-data.js";
import { SiteNotNamed, type ToolCall } from "../domain/tool-call.js";
import { FILE_CALL_BYTES } from "../domain/tool-file.js";
import { Internet } from "../ports/internet.js";
import { BackgroundRepository } from "../ports/background-repository.js";
import { SavedDataRepository } from "../ports/saved-data-repository.js";
import { OfficeAlarm } from "../ports/office-alarm.js";
import { RefusedSitesRepository } from "../ports/refused-sites-repository.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import { ToolCreatesRepository } from "../ports/tool-creates-repository.js";
import {
  A_USER,
  ATTACHMENTS,
  EchoingInternet,
  EVERYWHERE,
  officeRecordStandIns,
  pickedForAll,
  RecordedPeople,
  SwitchedAlarm,
  TOOL_QUESTIONS_PROVIDERS,
  TOOL_SECRETS_PROVIDERS,
} from "../shelf-tools.fixtures.js";
import {
  ChosenToolsFolder,
  FilesInMemory,
  NAS,
  NAS_TOOLS,
  toolFilesProviders,
} from "../tool-files.fixtures.js";
import { OfficeReads } from "./office-reads.js";
import { InstalledAppReads } from "./installed-app-reads.js";
import { RepositoryReads } from "./repository-reads.js";
import { ThreadAndAttachmentReads } from "./thread-and-attachment-reads.js";
import { REFUSED_SITES_SWEEP, RefusedSites } from "./refused-sites.js";
import { ShelfTools } from "./shelf-tools.js";
import { ToldCauses } from "./told-causes.js";
import { ToolCalls } from "./tool-calls.js";
import { ToolCreates } from "./tool-creates.js";
import { FILE_CHANGES_SWEEP } from "./file-changes.js";
import { RunOffice } from "./run-office.js";
import { ToolRecord } from "./tool-record.js";
import { DATA_COPIES_SWEEP, ToolData } from "./tool-data.js";
import { PostgresToolNotificationsRepository } from "../adapters/postgres/postgres-tool-notifications-repository.js";
import { ToolNotificationsRepository } from "../ports/tool-notifications-repository.js";
import type { ToolAccess } from "../domain/tool-access.js";
import { EVERY_MINUTES, MINUTES_APART } from "../domain/tool-schedule.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { ShelfToolNotified } from "../domain/shelf-tool-events.js";
import {
  ADDRESS_LENGTH,
  NOTIFICATION_LENGTH,
  NOTIFICATIONS_A_DAY,
  type NotificationOpens,
} from "../domain/tool-notification.js";
import { ToolNotifications } from "./tool-notifications.js";

const ANN = { kind: "user", user: { userId: "user-ann", name: "Ann Lee" } } as const;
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
const FETCH: ToolCall = {
  call: "fetch",
  request: { address: "http://192.168.1.4/", method: "GET", headers: [], body: null },
};

const files = new FilesInMemory();
const toolsFolder = new ChosenToolsFolder();
const internet = new EchoingInternet();
const people = new RecordedPeople();
let app: INestApplication;
let database: FreshTestDatabase;
let tools: ShelfTools;
let calls: ToolCalls;
let data: ToolData;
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
      ...TOOL_SECRETS_PROVIDERS,
      ...TOOL_QUESTIONS_PROVIDERS,
      { provide: Internet, useValue: internet },
      ...officeRecordStandIns(undefined, undefined, undefined, undefined, people),
      ...toolFilesProviders(files, toolsFolder),
      OfficeReads,
      { provide: OfficeAlarm, useValue: new SwitchedAlarm() },
      InstalledAppReads,
      RepositoryReads,
      ThreadAndAttachmentReads,
      ShelfTools,
      ToldCauses,
      RefusedSites,
      { provide: ToolNotificationsRepository, useClass: PostgresToolNotificationsRepository },
      ToolNotifications,
      ToolCalls,
      ToolCreates,
      ToolData,
      ToolRecord,
      { provide: BackgroundRepository, useClass: PostgresBackgroundRepository },
    ],
  }));
  tools = app.get(ShelfTools);
  calls = app.get(ToolCalls);
  data = app.get(ToolData);
  schedule = app.get(Schedule);
});

afterAll(async () => {
  await app.close();
  await database.drop();
});

function declaring(fields: object) {
  const declaration = JSON.stringify({ format: 1, page: "index.html", ...fields });
  return {
    changed: "Declares it.",
    files: {
      write: [
        { path: "tool.json", text: declaration },
        { path: "index.html", text: "<p>Bins</p>" },
      ],
      edit: [],
      remove: [],
    },
  };
}

async function aTool(fields: object = {}): Promise<string> {
  const details = { name: "Bins", whatItDoes: "Says it.", icon: "trash-2", colour: "green" };
  return (await tools.create(details, declaring(fields), BY_CTO)).id;
}

function call(toolId: string, made: ToolCall, version = 1): Promise<unknown> {
  return calls.answer({ toolId, version, page: PAGE, openedBy: ANN.user }, made);
}

function set(toolId: string, name: string, value: unknown, version = 1): Promise<unknown> {
  return call(toolId, { call: "data.set", name, value }, version);
}

function get(toolId: string, name: string, version = 1): Promise<unknown> {
  return call(toolId, { call: "data.get", name }, version);
}

/** A tool with "bins" saved by version 1, and version 2 in use, which keeps it in a new shape. */
async function reshaped(): Promise<string> {
  const id = await aTool();
  await set(id, "bins", ["glass"]);
  await tools.change(id, 1, declaring({ dataFormat: 2 }), BY_CTO);
  return id;
}

async function converted(): Promise<string> {
  const id = await reshaped();
  const { revision } = (await call(id, { call: "data.read-to-convert" }, 2)) as {
    revision: number;
  };
  await call(id, { call: "data.convert", revision, values: { bins: { glass: true } } }, 2);
  return id;
}

describe("a tool's calls", { timeout: 30_000 }, () => {
  it("are held to the limits the contract tells", () => {
    expect([VALUE_NAME_LENGTH, VALUE_BYTES, DATA_BYTES, DATA_VALUES, FILE_CALL_BYTES]).toEqual([
      SHELF_TOOL_VALUE_NAME_MAX_LENGTH,
      SHELF_TOOL_VALUE_MAX_BYTES,
      SHELF_TOOL_DATA_MAX_BYTES,
      SHELF_TOOL_DATA_MAX_VALUES,
      SHELF_TOOL_FILE_CALL_MAX_BYTES,
    ]);
  });

  it("save and read the tool's own data, and never another's", async () => {
    const [mine, others] = [await aTool(), await aTool()];
    await set(mine, "bins/glass", { day: 3 });
    await set(others, "theirs", "kept apart");

    expect(await get(mine, "bins/glass")).toMatchObject({ value: { day: 3 } });
    expect(await get(mine, "theirs")).toEqual({ revision: 0 });
    expect(await call(mine, { call: "data.list", startsWith: "" })).toEqual({
      names: ["bins/glass"],
    });
    await call(mine, { call: "data.delete", name: "theirs" });
    expect(await get(others, "theirs")).toMatchObject({ value: "kept apart" });
  });

  it("don't write over a value changed meanwhile", async () => {
    const id = await aTool();
    const add = (value: number, ifRevision: number) =>
      call(id, { call: "data.set", name: "count", value, ifRevision });

    const outcomes = await Promise.all([add(1, 0), add(2, 0)]);
    expect(outcomes).toEqual(expect.arrayContaining([{ saved: true }, { saved: false }]));
    const { revision } = (await get(id, "count")) as { revision: number };
    expect(await add(3, revision)).toEqual({ saved: true });
  });

  it("refuse what passes a limit, and change nothing", async () => {
    const id = await aTool();
    const megabyte = "a".repeat(VALUE_BYTES - 2);
    await expect(set(id, "big", `${megabyte}a`)).rejects.toMatchObject({ code: "limit" });
    await expect(set(id, "a".repeat(201), 1)).rejects.toMatchObject({ code: "limit" });
    await expect(set(id, "a\0", 1)).rejects.toMatchObject({ code: "wrong-call" });

    for (let each = 0; each < 20; each++) await set(id, `value ${each}`, megabyte);
    await expect(set(id, "one more", 1)).rejects.toMatchObject({ code: "limit" });
    expect(await data.saved(id)).toMatchObject({ values: 20, bytes: DATA_BYTES });
  });

  it("are refused while the tool is switched off or removed", async () => {
    const id = await aTool();
    await tools.switchOff(id, ANN);
    await expect(set(id, "a", 1)).rejects.toMatchObject({ code: "switched-off" });
    await expect(call(id, FETCH)).rejects.toMatchObject({ code: "switched-off" });
    await tools.remove(id, ANN);
    await expect(get(id, "a")).rejects.toMatchObject({ code: "switched-off" });
  });

  it("reach the home network only while the users allow it", async () => {
    const id = await aTool({ access: { "reach-home-network": "To read the meter." } });
    const homeNetwork = async () => {
      await call(id, FETCH);
      return internet.sent.at(-1)?.rules.homeNetwork;
    };

    await expect(homeNetwork()).rejects.toMatchObject({ code: "switched-off" });
    await tools.useReviewed(id, 1, { access: {} }, A_USER);
    expect(await homeNetwork()).toBe(false);
    await tools.giveAccess(id, 1, "reach-home-network", "allowed", A_USER);
    expect(await homeNetwork()).toBe(true);
    await tools.takeBackAccess(id, "reach-home-network");
    expect(await homeNetwork()).toBe(false);

    await tools.giveAccess(id, 1, "reach-home-network", "allowed", A_USER);
    await tools.change(id, 1, declaring({}), BY_CTO);
    expect(await homeNetwork()).toBe(false);
    await expect(tools.giveAccess(id, 2, "reach-home-network", "allowed", A_USER)).rejects.toThrow(
      "Version 2 doesn't ask for this access.",
    );
  });

  it("reach it by no version but the one the user read as they allowed it", async () => {
    const asking = { access: { "reach-home-network": "To read the meter." } };
    const id = await aTool(asking);
    await tools.change(id, 1, declaring(asking), BY_CTO);
    await tools.useReviewed(id, 2, { access: {} }, A_USER);

    await expect(tools.giveAccess(id, 1, "reach-home-network", "allowed", A_USER)).rejects.toThrow(
      "Version 2 is in use now.",
    );
    await tools.giveAccess(id, 2, "reach-home-network", "allowed", A_USER);
    expect(await tools.takeBackAccess(id, "reach-home-network")).toMatchObject({ access: {} });
  });

  it("send at most 300 requests a minute", async () => {
    const id = await aTool();
    schedule.setTime(new Date());
    for (let each = 0; each < REQUESTS_A_MINUTE; each++) await call(id, FETCH);
    await expect(call(id, FETCH)).rejects.toMatchObject({ code: "limit" });
    schedule.setTime(new Date(schedule.now().getTime() + 61_000));
    await expect(call(id, FETCH)).resolves.toMatchObject({ status: 200 });
    schedule.followSystemTime();
  });
});

describe("the people a tool may ask", { timeout: 30_000 }, () => {
  it("are those picked who can be asked now, at Asked first too, and none while it is Off", async () => {
    const access = { "ask-people": "To sum up the day." };
    const id = await aTool({ access, sites: {} });
    await tools.useReviewed(id, 1, { access: {} }, A_USER);
    const list = () => call(id, { call: "people.list" });
    await expect(list()).rejects.toMatchObject({
      code: "not-allowed",
      message: "This tool may not ask people.",
    });

    await tools.giveAccess(id, 1, "ask-people", "asked", A_USER, 50_000);
    await expect(list()).rejects.toMatchObject({ code: "no-people" });
    await tools.setPeople(id, "ask-people", ["cto", "developer"], A_USER);
    const andy = { id: "cto", name: "Andy" };
    expect(await list()).toEqual({ people: [andy, { id: "developer", name: "Jim" }] });
    await tools.giveAccess(id, 1, "ask-people", "allowed", A_USER);
    people.people = people.people.filter(({ roleKey }) => roleKey === "cto");
    expect(await list()).toEqual({ people: [andy] });
  });
});

describe("the Attachments a tool opens", { timeout: 30_000 }, () => {
  const OPEN: ToolCall = { call: "attachments.text", id: ATTACHMENTS.shown, from: 0 };

  it("are opened one at a time a tool, while its other calls go on", async () => {
    const access = { "read-attachments": "To read them." };
    const openers = await Promise.all(
      [1, 2].map(async () => {
        const id = await aTool({ access, sites: {} });
        const allowed: ToolAccess = { "read-attachments": "allowed" };
        const projects = pickedForAll(allowed, EVERYWHERE);
        await tools.useReviewed(id, 1, { access: allowed, projects }, A_USER);
        return id;
      }),
    );
    const [mine = "", others = ""] = openers;
    const answers: (() => void)[] = [];
    const opening = vi
      .spyOn(app.get(ThreadAndAttachmentReads), "answer")
      .mockImplementation(
        () => new Promise((resolve) => answers.push(() => resolve({ text: "", next: null }))),
      );
    try {
      const reads = [call(mine, OPEN), call(mine, OPEN)];
      await vi.waitFor(() => expect(opening).toHaveBeenCalledTimes(1));
      reads.push(call(others, OPEN));
      await vi.waitFor(() => expect(opening).toHaveBeenCalledTimes(2));
      expect(await get(mine, "bins")).toEqual({ revision: 0 });
      expect(opening).toHaveBeenCalledTimes(2);

      answers[0]?.();
      await vi.waitFor(() => expect(opening).toHaveBeenCalledTimes(3));
      for (const answer of answers) answer();
      await Promise.all(reads);
    } finally {
      opening.mockRestore();
    }
  });
});

describe("the sites a tool may reach", { timeout: 30_000 }, () => {
  const SITES = { "a.example": "To read.", "b.example": "To read more." };

  it("holds a tool to those the user allowed, whichever version is open", async () => {
    const id = await aTool({ sites: SITES });
    const sites = async () => {
      await call(id, FETCH);
      return internet.sent.at(-1)?.rules.sites;
    };
    expect(await sites()).toEqual(["a.example", "b.example"]);

    await tools.setSites(id, 1, { site: "a.example", allowed: false }, A_USER);
    expect(await sites()).toEqual(["b.example"]);
    await expect(
      tools.setSites(id, 1, { site: "c.example", allowed: true }, A_USER),
    ).rejects.toThrow("doesn't name c.example");
    await expect(tools.setSites(id, 1, "whole-internet", A_USER)).rejects.toThrow(
      "names its sites",
    );
  });

  it("are refused an open page by name, joined within the hour and capped", async () => {
    const id = await aTool({ sites: {} });
    const ask = async (site: string) => {
      internet.refusal = new SiteNotNamed(site);
      await expect(call(id, FETCH)).rejects.toMatchObject({ code: "site-not-named" });
      internet.refusal = undefined;
    };
    const refused = app.get(RefusedSites);
    await ask("a.example");
    await ask("a.example");
    expect(await refused.lastWeek(id)).toEqual([{ site: "a.example", times: 2 }]);

    const by = { toolId: id, version: 1, openedBy: ANN.user };
    for (let each = 0; each < 52; each++) await refused.record({ ...by, site: `s${each}.example` });
    await refused.record({ ...by, site: `${"x".repeat(400)}.example` });
    const kept = await refused.lastWeek(id);
    expect(kept).toHaveLength(51);
    expect(kept[0]).toEqual({ site: SHELF_TOOL_OTHER_SITES, times: 4 });

    schedule.setTime(new Date(schedule.now().getTime() + 91 * DAY_MS));
    await schedule.runDaily(REFUSED_SITES_SWEEP);
    expect(await app.get(RefusedSitesRepository).newest(id, undefined, 100)).toEqual([]);
    schedule.followSystemTime();
  });
});

describe("saved data in a new shape", { timeout: 30_000 }, () => {
  it("is converted whole, once, after a copy was kept", async () => {
    const id = await reshaped();
    expect((await data.saved(id)).copies).toMatchObject([
      { before: { kind: "version", version: 2 }, dataFormat: 1, values: 1 },
    ]);
    await expect(get(id, "bins", 2)).rejects.toMatchObject({ code: "convert-first" });

    const read = (await call(id, { call: "data.read-to-convert" }, 2)) as { revision: number };
    expect(read).toMatchObject({ needed: true, from: 1, values: { bins: ["glass"] } });
    const convert: ToolCall = {
      call: "data.convert",
      revision: read.revision,
      values: { bins: { glass: true } },
    };
    expect(await call(id, convert, 2)).toEqual({ saved: true });
    expect(await call(id, convert, 2)).toEqual({ saved: false });

    expect(await call(id, { call: "data.read-to-convert" }, 2)).toEqual({ needed: false });
    expect(await get(id, "bins", 2)).toMatchObject({ value: { glass: true } });
    await expect(set(id, "bins", [], 1)).rejects.toMatchObject({ code: "reload-first" });
  });

  it("has a user choose what an earlier version starts with", async () => {
    const id = await converted();
    expect(await tools.useVersion(id, 1, BY_CTO.author)).toMatchObject({
      versionInUse: 2,
      waitingVersion: 1,
    });
    expect((await tools.versions(id)).at(-1)?.waitsFor).toEqual([
      { kind: "older-data", by: BY_CTO.author },
    ]);
    await expect(tools.useReviewed(id, 1, { access: {} }, A_USER)).rejects.toThrow(
      "Choose which data",
    );
    const [copy] = (await data.saved(id)).copies;

    await tools.useReviewed(id, 1, { access: {}, data: { copyId: copy!.id } }, A_USER);
    expect(await get(id, "bins")).toMatchObject({ value: ["glass"] });
    // Version 2, still open somewhere, never converts the data under version 1.
    await expect(call(id, { call: "data.read-to-convert" }, 2)).rejects.toMatchObject({
      code: "reload-first",
    });
    expect((await data.saved(id)).copies).toMatchObject([
      { before: { kind: "going-back", version: 1 }, dataFormat: 2 },
      { before: { kind: "version", version: 2 }, dataFormat: 1 },
    ]);
  });

  it("is no reason to wait any more once it was cleared", async () => {
    const id = await converted();
    await tools.useVersion(id, 1, BY_CTO.author);
    await tools.clearData(id);
    expect(await tools.useVersion(id, 1, BY_CTO.author)).toMatchObject({ versionInUse: 1 });
  });

  it("goes back with the data as it is now, when the user says so", async () => {
    const id = await converted();
    await tools.useReviewed(id, 1, { access: {}, data: { copyId: null } }, A_USER);
    expect(await get(id, "bins")).toMatchObject({ value: { glass: true } });
  });
});

describe("the copies of a tool's data", { timeout: 30_000 }, () => {
  it("are kept before Clear and Bring back, and reached by their own tool alone", async () => {
    const [id, another] = [await aTool(), await aTool()];
    await set(id, "bins", 1);
    await tools.clearData(id);
    const [copy] = (await data.saved(id)).copies;
    expect(copy).toMatchObject({ before: { kind: "clear" }, values: 1 });
    expect(await get(id, "bins")).toEqual({ revision: 0 });

    await expect(tools.bringBackCopy(another, copy!.id)).rejects.toThrow("isn't kept any more");
    await expect(data.copyJson(another, copy!.id)).rejects.toThrow("isn't kept any more");
    await set(id, "paper", 2);
    await tools.bringBackCopy(id, copy!.id);
    expect(JSON.parse(await data.valuesJson(id))).toEqual({ bins: 1 });
    expect((await data.saved(id)).copies[0]).toMatchObject({ before: { kind: "bring-back" } });
  });

  it("are the newest five, for 30 days", async () => {
    const id = await aTool();
    for (let each = 0; each <= KEPT_COPIES; each++) {
      await set(id, "round", each);
      await tools.clearData(id);
    }
    expect((await data.saved(id)).copies).toHaveLength(KEPT_COPIES);

    schedule.setTime(new Date(Date.now() + 31 * DAY_MS));
    await schedule.runDaily(DATA_COPIES_SWEEP);
    schedule.followSystemTime();
    expect((await data.saved(id)).copies).toEqual([]);
  });
});

/** A tool allowed its own folder, in the NAS's tools' folder. */
async function keepingFiles(setting: "read-only" | "read-and-write"): Promise<string> {
  toolsFolder.place = NAS_TOOLS;
  const id = await aTool({
    access: { "own-folder": { setting, why: "To keep reports." } },
    sites: {},
  });
  await tools.useReviewed(id, 1, { access: { "own-folder": setting } }, A_USER);
  return id;
}

describe("the files in a tool's own folder", { timeout: 30_000 }, () => {
  const TEXT = new TextEncoder().encode("Today");
  const WRITE = {
    call: "files.write",
    path: "reports/today.md",
    content: TEXT,
    changeTag: null,
  } as const;
  const LIST = { call: "files.list", folder: "" } as const;

  it("are read, written, moved and deleted, whatever is already gone harmless", async () => {
    const id = await keepingFiles("read-and-write");
    const { changeTag } = (await call(id, WRITE)) as { changeTag: string };
    expect(await call(id, LIST)).toEqual({
      entries: [
        {
          path: "reports/today.md",
          name: "today.md",
          kind: "file",
          size: 5,
          changedAt: null,
          changeTag,
        },
      ],
      next: null,
    });
    const read = { call: "files.read", path: WRITE.path, from: 1, to: 3 } as const;
    expect(await call(id, read)).toEqual({ bytes: TEXT.slice(1, 3), size: 5, changeTag });
    expect(await call(id, { ...read, path: "no.md" })).toBeNull();
    expect(await call(id, { call: "files.make-folder", path: "old" })).toBeNull();
    await expect(call(id, WRITE)).rejects.toMatchObject({ code: "changed-since" });

    const move = { call: "files.move", path: WRITE.path, toPath: "old/a.md", changeTag } as const;
    expect(await call(id, move)).toEqual({ changeTag });
    await expect(call(id, move)).rejects.toMatchObject({ code: "changed-since" });
    const gone = { call: "files.delete", path: "old/a.md", changeTag } as const;
    expect(await call(id, gone)).toEqual({ wasThere: true });
    expect(await call(id, gone)).toEqual({ wasThere: false });
  });

  it("are only read by a tool allowed Read only, and are no other tool's", async () => {
    const id = await keepingFiles("read-only");
    expect(await call(id, LIST)).toEqual({ entries: [], next: null });
    await expect(call(id, WRITE)).rejects.toMatchObject({ code: "not-allowed" });
    await expect(call(await aTool(), LIST)).rejects.toMatchObject({ code: "not-allowed" });
    await tools.switchOff(id, ANN);
    await expect(call(id, LIST)).rejects.toMatchObject({ code: "switched-off" });
  });

  it("are refused past the limit, with a wrong range, and when the storage or folder isn't there", async () => {
    const id = await keepingFiles("read-and-write");
    const tooLong = { ...WRITE, content: new Uint8Array(FILE_CALL_BYTES + 1) };
    await expect(call(id, tooLong)).rejects.toMatchObject({ code: "limit" });
    const backwards = { call: "files.read", path: "a", from: 3, to: 2 } as const;
    await expect(call(id, backwards)).rejects.toMatchObject({ code: "wrong-call" });

    files.fail(NAS, "No route to host");
    await expect(call(id, LIST)).rejects.toMatchObject({ code: "files-unreachable" });
    files.fail(NAS, null);
    files.folders.clear();
    await expect(call(id, LIST)).rejects.toMatchObject({ code: "files-gone" });
  });

  it("open for the user by the rules of a read, with why one doesn't", async () => {
    const id = await keepingFiles("read-and-write");
    await call(id, WRITE);
    await call(id, { call: "files.make-folder", path: "old" });
    expect(await calls.fileToOpen(id, WRITE.path)).toMatchObject({ filesSpaceId: NAS });

    const refusedWith = async (code: string, toolId: string, path: string) =>
      expect(calls.fileToOpen(toolId, path)).rejects.toMatchObject({ code });
    await refusedWith("changed-since", id, "no.md");
    await refusedWith("wrong-call", id, "old");
    await refusedWith("wrong-call", id, "../a.md");
    await refusedWith("not-allowed", await aTool(), WRITE.path);
    files.folders.clear();
    await refusedWith("files-gone", id, WRITE.path);
  });

  it("are in the record, a page's changes of an hour together and a run's with the run", async () => {
    const id = await keepingFiles("read-and-write");
    schedule.setTime(new Date("2026-12-26T10:00:00.000Z"));
    const change = async (path: string) => {
      const { changeTag } = (await call(id, { ...WRITE, path })) as { changeTag: string };
      await call(id, { call: "files.delete", path, changeTag });
      await call(id, { call: "files.delete", path, changeTag });
      await call(id, { call: "files.make-folder", path: "old" });
    };
    await Promise.all([change("a"), change("b")]);
    schedule.setTime(new Date("2026-12-26T10:59:00.000Z"));
    await change("c");
    schedule.setTime(new Date("2026-12-26T12:00:00.000Z"));
    await change("d");

    const counts = async () =>
      (await app.get(ToolRecord).page(id, undefined)).entries.flatMap((entry) =>
        entry.kind === "files" ? [entry.changes] : [],
      );
    expect(await counts()).toMatchObject([
      { files: { written: 1, moved: 0, deleted: 1 } },
      {
        firstAt: new Date("2026-12-26T10:00:00.000Z"),
        at: new Date("2026-12-26T10:59:00.000Z"),
        files: { written: 3, moved: 0, deleted: 3 },
      },
    ]);

    const run = new RunOffice(calls, { toolId: id, version: 1, page: PAGE, openedBy: null });
    await run.answer({ ...WRITE, path: "run" });
    await run.answer({ call: "files.delete", path: "gone", changeTag: null });
    expect(run.work.files).toEqual({ written: 1, moved: 0, deleted: 0 });
    expect(await counts()).toHaveLength(2);

    schedule.setTime(new Date(schedule.now().getTime() + 91 * DAY_MS));
    await schedule.runDaily(FILE_CHANGES_SWEEP);
    schedule.followSystemTime();
    expect(await counts()).toEqual([]);
  });
});

function notify(text = "vite 9 is out", opens: NotificationOpens = { kind: "tool" }): ToolCall {
  return { call: "notify", text, opens };
}

function refusesCall(code: string, toolId: string, made: ToolCall): Promise<void> {
  return expect(call(toolId, made)).rejects.toMatchObject({ code });
}

describe("telling the users, and opening records", { timeout: 30_000 }, () => {
  it("has the limits the contract tells, as the schedule's", () => {
    expect([ADDRESS_LENGTH, NOTIFICATION_LENGTH, NOTIFICATIONS_A_DAY]).toEqual([
      SHELF_TOOL_ADDRESS_MAX_LENGTH,
      SHELF_TOOL_NOTIFICATION_MAX_LENGTH,
      SHELF_TOOL_NOTIFICATIONS_A_DAY,
    ]);
    expect(MINUTES_APART).toBe(SHELF_TOOL_SCHEDULE_MINUTES_APART);
    expect(EVERY_MINUTES).toEqual(SHELF_TOOL_SCHEDULE_EVERY_MINUTES);
  });

  const TELL = {
    "send-notifications": "To tell you.",
    "own-folder": { setting: "read-only", why: "To keep." },
  };
  const told: ShelfToolNotified[] = [];

  beforeAll(() => {
    app.get(EventBus).subscribe(ShelfToolNotified, (event) => void told.push(event));
  });

  async function tellingTool(access: ToolAccess = { "send-notifications": "allowed" }) {
    told.length = 0;
    const id = await aTool({ sites: {}, access: { ...TELL, "open-records": "To show it." } });
    await tools.useReviewed(id, 1, { access }, A_USER);
    return id;
  }
  it("sends one line, told with the tool's name and mark and kept in its record", async () => {
    const id = await tellingTool();
    const opens = { kind: "task", id: PAGE } as const;
    expect(await call(id, notify(" vite 9 is out ", opens))).toBeNull();
    expect(told).toMatchObject([
      {
        tool: { id, name: "Bins", icon: "trash-2", colour: "green" },
        text: "vite 9 is out",
        opens,
      },
    ]);
    const { entries } = await app.get(ToolRecord).page(id, undefined);
    expect(entries).toMatchObject([
      { kind: "notification", notification: { text: "vite 9 is out", opens, openedBy: ANN.user } },
      { kind: "access" },
    ]);
  });

  it("refuses what it may not send, saying why", async () => {
    await refusesCall("not-allowed", await tellingTool({}), notify());
    const id = await tellingTool();
    await refusesCall("wrong-call", id, notify("  "));
    await refusesCall("wrong-call", id, notify("one\ntwo"));
    await refusesCall("wrong-call", id, notify("a".repeat(201)));
    await refusesCall("not-allowed", id, notify("New", { kind: "file", path: "a.md" }));
    const address = (given: string) => notify("New", { kind: "address", address: given });
    await refusesCall("wrong-call", id, address("http://example.com/"));
    await refusesCall("limit", id, address(`https://example.com/${"a".repeat(2_000)}`));
    expect(told).toEqual([]);
  });

  it("sends 20 an office day, then no more until the next", async () => {
    const id = await tellingTool();
    schedule.setTime(new Date(2026, 11, 26, 23, 0));
    const sent = await Promise.allSettled(Array.from({ length: 21 }, () => call(id, notify())));
    expect(sent.filter(({ status }) => status === "fulfilled")).toHaveLength(20);
    await expect(call(id, notify())).rejects.toMatchObject({ code: "limit" });
    schedule.setTime(new Date(2026, 11, 27, 0, 0));
    expect(await call(id, notify())).toBeNull();
    schedule.followSystemTime();
    expect(told).toHaveLength(21);
  });

  it("lets the page alone open a record, once allowed, and tells nothing of it", async () => {
    const open: ToolCall = { call: "open-record", record: { kind: "idea", id: PAGE } };
    await expect(call(await tellingTool(), open)).rejects.toMatchObject({ code: "not-allowed" });
    const id = await tellingTool({ "open-records": "allowed" });
    expect(await call(id, open)).toBeNull();
    const inBackground = { toolId: id, version: 1, page: PAGE, openedBy: null };
    await expect(calls.answer(inBackground, open)).rejects.toMatchObject({ code: "wrong-call" });
  });
});
