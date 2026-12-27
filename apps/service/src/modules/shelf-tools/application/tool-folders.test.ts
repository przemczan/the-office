import type { INestApplication } from "@nestjs/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startTestApplication } from "../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../test/test-database.js";
import { EventsModule } from "../../../platform/events/events.module.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import type { ManualSchedule } from "../../../platform/schedule/schedule.fixtures.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { ScheduleModule } from "../../../platform/schedule/schedule.module.js";
import {
  FilesSpaceEntryMoved,
  FilesSpaceReachableAgain,
  FilesSpaceRefusedAsFull,
  FilesSpaceRemoved,
  FilesSpaceWriteSucceeded,
  ToolsFolderSet,
} from "../../files/index.js";
import { FilesSpacesEvents } from "../adapters/files-spaces/files-spaces-events.js";
import { PostgresShelfToolRepository } from "../adapters/postgres/postgres-shelf-tool-repository.js";
import { ShelfToolFoldersChanged } from "../domain/shelf-tool-events.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import type { FolderPlace } from "../ports/tool-file-store.js";
import { A_USER, officeRecordStandIns } from "../shelf-tools.fixtures.js";
import {
  ChosenToolsFolder,
  CLOUD,
  CLOUD_TOOLS,
  FilesInMemory,
  NAS,
  NAS_TOOLS,
  toolFilesProviders,
} from "../tool-files.fixtures.js";
import { FolderWriteGate } from "./folder-write-gate.js";
import { ShelfTools } from "./shelf-tools.js";
import { ToolFolderMoves } from "./tool-folder-moves.js";
import { ToolFolderViews } from "./tool-folder-views.js";
import { SIZES_TOLD_MS, TOOL_FOLDERS_SETTLE, ToolFolders } from "./tool-folders.js";

const ANN = { userId: "user-ann", name: "Ann Lee" };
const BY_ANN = { author: { kind: "user", user: ANN }, askedBy: null } as const;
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

/** One start of The Office, over the test's database and Files spaces. */
interface Office {
  readonly app: INestApplication;
  readonly tools: ShelfTools;
  readonly folders: ToolFolders;
  readonly moves: ToolFolderMoves;
  readonly views: ToolFolderViews;
  readonly events: EventBus;
  readonly schedule: ManualSchedule;
}

let database: FreshTestDatabase;
let files: FilesInMemory;
let setting: ChosenToolsFolder;
let office: Office;

beforeEach(async () => {
  database = await freshTestDatabase();
  files = new FilesInMemory();
  setting = new ChosenToolsFolder();
  office = await startOffice();
});

afterEach(async () => {
  await office.app.close();
  await database.drop();
});

async function startOffice(): Promise<Office> {
  const { app } = await startTestApplication({
    database: { url: database.url },
    imports: [EventsModule, ScheduleModule],
    providers: [
      { provide: ShelfToolRepository, useClass: PostgresShelfToolRepository },
      ...toolFilesProviders(files, setting),
      ...officeRecordStandIns(),
      FilesSpacesEvents,
      ShelfTools,
      ToolFolderMoves,
      ToolFolderViews,
    ],
  });
  return {
    app,
    tools: app.get(ShelfTools),
    folders: app.get(ToolFolders),
    moves: app.get(ToolFolderMoves),
    views: app.get(ToolFolderViews),
    events: app.get(EventBus),
    schedule: app.get(Schedule),
  };
}

/** A tool that asks for its files, allowed them unless told. */
async function aTool(name: string, isAllowed = true): Promise<string> {
  const access = { "own-folder": { setting: "read-and-write", why: "To keep reports." } };
  const { id } = await office.tools.create(
    { name, whatItDoes: "Reports.", icon: "trash-2", colour: "green" },
    {
      changed: "Asks.",
      files: {
        write: [
          {
            path: "tool.json",
            text: JSON.stringify({ format: 1, page: "index.html", access, sites: {} }),
          },
          { path: "index.html", text: "<p>Reports</p>" },
        ],
        edit: [],
        remove: [],
      },
    },
    BY_CTO,
  );
  if (isAllowed) {
    await office.tools.useReviewed(id, 1, { access: { "own-folder": "read-and-write" } }, A_USER);
  }
  return id;
}

/** Tools each with a folder in the NAS's tools' folder, by name. */
async function toolsWithFolders(...names: string[]): Promise<string[]> {
  setting.place = NAS_TOOLS;
  const ids: string[] = [];
  for (const name of names) ids.push(await aTool(name));
  await vi.waitFor(() => expect(files.folders.size).toBe(names.length));
  return ids;
}

async function folderOf(toolId: string) {
  return office.folders.folderFor(await office.tools.get(toolId));
}

async function moved(): Promise<void> {
  await vi.waitFor(async () => {
    const { move } = await office.views.overview();
    expect(move?.state).not.toBe("moving");
  });
}

/** Each tool's folder: which Files space it is in, and its part in the move with why it was left. */
async function whereabouts() {
  const { tools } = await office.views.overview();
  return tools.map(({ tool, folder, move }) => [
    tool.name,
    folder.filesSpaceName,
    move?.state ?? null,
    move?.why ?? null,
  ]);
}

function choose(place: FolderPlace): Promise<void> {
  return office.moves.choose(place, ANN);
}

describe("a tool's own folder", { timeout: 30_000 }, () => {
  it("is made as Files is allowed, once, and for no other tool", async () => {
    setting.place = NAS_TOOLS;
    await aTool("Refused", false);
    const id = await aTool("Radar");
    const tool = await office.tools.get(id);
    const found = await Promise.all([1, 2, 3].map(() => office.folders.folderFor(tool)));

    expect(new Set(found.map(({ folderId }) => folderId)).size).toBe(1);
    await office.schedule.runDaily(TOOL_FOLDERS_SETTLE);
    expect(files.names()).toEqual(["tools/Radar"]);
    expect(files.changes).toEqual([
      { what: "make tools/Radar", by: { kind: "tool", id, name: "Radar" } },
    ]);
    expect((await office.views.marks()).tools).toMatchObject([{ toolId: id, filesSpaceId: NAS }]);
  });

  it("waits for a tools' folder, then for its storage", async () => {
    const id = await aTool("Radar");
    expect(await office.views.ofTool(id)).toEqual({ folder: null, trouble: { kind: "not-set" } });
    await expect(folderOf(id)).rejects.toMatchObject({ code: "files-not-set" });

    files.fail(NAS, "No route to host");
    setting.place = NAS_TOOLS;
    await office.events.publish(new ToolsFolderSet(NAS, NAS_TOOLS.folderId, BY_ANN));
    await expect(folderOf(id)).rejects.toMatchObject({
      code: "files-unreachable",
      message: "NAS can't be reached.",
    });
    expect((await office.views.ofTool(id)).trouble).toMatchObject({ kind: "unreachable" });

    files.fail(NAS, null);
    await office.events.publish(new FilesSpaceReachableAgain(NAS, "NAS"));
    await vi.waitFor(() => expect(files.names()).toEqual(["tools/Radar"]));
  });

  it("once gone is made again by the user alone", async () => {
    const [id = ""] = await toolsWithFolders("Radar");
    await expect(office.folders.makeAnew(id, ANN)).rejects.toThrow("isn't gone");
    files.folders.clear();

    await office.schedule.runDaily(TOOL_FOLDERS_SETTLE);
    expect(files.names()).toEqual([]);
    expect(await office.views.ofTool(id)).toMatchObject({
      folder: { path: null, filesSpaceName: "NAS", bytes: 0 },
      trouble: { kind: "gone" },
    });

    setting.place = undefined;
    await expect(office.folders.makeAnew(id, ANN)).rejects.toThrow("No folder is chosen");
    setting.place = CLOUD_TOOLS;
    await office.folders.makeAnew(id, ANN);
    expect(files.changes.at(-1)).toEqual({
      what: "make tools/Radar",
      by: { kind: "user", user: ANN },
    });
    expect(await office.views.ofTool(id)).toMatchObject({
      folder: { path: "tools/Radar", filesSpaceId: CLOUD },
      trouble: null,
    });
  });

  it("once gone works again when it is brought back, and is looked for at each start", async () => {
    const [id = ""] = await toolsWithFolders("Radar");
    const { folderId } = await folderOf(id);
    files.gone.add(folderId);
    let told = 0;
    office.events.subscribe(ShelfToolFoldersChanged, () => void (told += 1));

    await office.schedule.runDaily(TOOL_FOLDERS_SETTLE);
    expect(told).toBe(1);
    expect(await office.views.ofTool(id)).toMatchObject({
      folder: { path: null, bytes: 0 },
      trouble: { kind: "gone" },
    });

    files.gone.delete(folderId);
    expect((await office.views.ofTool(id)).trouble).toBeNull();
    await expect(office.folders.makeAnew(id, ANN)).rejects.toThrow("isn't gone");
    files.gone.add(folderId);
    files.fail(NAS, "No route to host");
    await expect(office.folders.makeAnew(id, ANN)).rejects.toThrow("NAS: No route to host");
    files.fail(NAS, null);
    await office.folders.makeAnew(id, ANN);
    expect((await folderOf(id)).folderId).not.toBe(folderId);
  });

  it("tells Files which folders are the tools'", async () => {
    const [id = ""] = await toolsWithFolders("Radar");
    expect(await files.toolsFolderIds()).toEqual([(await folderOf(id)).folderId]);
  });

  it("whose rename a restart cut is settled before it is renamed again", async () => {
    const [id = ""] = await toolsWithFolders("Radar");
    const away = {
      state: "stayed",
      why: "NAS is away.",
      unreachable: true,
      leftBehind: null,
    } as const;
    let stop!: () => void;
    const hasStarted = vi.fn<() => void>();
    files.beforeRename = () => {
      hasStarted();
      return new Promise((resolve) => (stop = () => resolve(away)));
    };
    await office.tools.rename(id, { name: "Release radar" });
    await vi.waitFor(() => expect(hasStarted).toHaveBeenCalled());
    expect((await office.views.overview()).move).toBeNull();
    const crashed = office;
    office = await startOffice();
    files.beforeRename = () => Promise.resolve(undefined);

    const leftBehind = { filesSpaceId: NAS, path: "tools/Release radar", error: "Restarted." };
    files.settled = away;
    await office.schedule.runDaily(TOOL_FOLDERS_SETTLE);
    expect(files.names()).toEqual(["tools/Radar"]);
    files.settled = { state: "stayed", why: "Restarted.", unreachable: false, leftBehind };
    await office.schedule.runDaily(TOOL_FOLDERS_SETTLE);

    expect(files.names()).toEqual(["tools/Release radar"]);
    expect(await folderOf(id)).toMatchObject({ namedAfter: "Release radar", move: null });
    expect((await office.views.overview()).leftovers).toMatchObject([leftBehind]);
    stop();
    await crashed.app.close();
  });

  it("whose rename its storage dropped out of is settled once that answers again", async () => {
    const [id = ""] = await toolsWithFolders("Radar");
    const stayed = { state: "stayed", why: "NAS is away.", unreachable: true } as const;
    const dropped = vi.fn<FilesInMemory["beforeRename"]>(() =>
      Promise.resolve({ ...stayed, leftBehind: null }),
    );
    files.beforeRename = dropped;
    await office.tools.rename(id, { name: "Release radar" });
    await vi.waitFor(() => expect(dropped).toHaveBeenCalled());
    expect(files.names()).toEqual(["tools/Radar"]);

    files.beforeRename = () => Promise.reject(new Error("Renamed before it was settled."));
    await office.events.publish(new FilesSpaceReachableAgain(NAS, "NAS"));
    await vi.waitFor(async () => {
      expect(await folderOf(id)).toMatchObject({ namedAfter: "Release radar", move: null });
    });
    expect(files.names()).toEqual(["tools/Release radar"]);
  });

  it("is renamed with its tool, a user's own name kept until then", async () => {
    const [id = ""] = await toolsWithFolders("Radar");
    const { folderId } = await folderOf(id);
    const kept = files.folders.get(folderId)!;
    kept.place = { ...kept.place, path: "tools/Mine" };

    await office.tools.rename(id, { whatItDoes: "Reports more." });
    await office.schedule.runDaily(TOOL_FOLDERS_SETTLE);
    expect(files.names()).toEqual(["tools/Mine"]);
    await office.tools.rename(id, { name: "Release radar" });
    await vi.waitFor(() => expect(files.names()).toEqual(["tools/Release radar"]));
  });

  it("stays while Files is Off, the tool is removed, and after it is deleted for good", async () => {
    const [id = ""] = await toolsWithFolders("Radar");
    await office.tools.takeBackAccess(id, "own-folder");
    expect((await office.views.overview()).tools).toMatchObject([{ folder: { files: 0 } }]);
    await office.tools.remove(id, { kind: "user", user: ANN });
    expect((await office.views.overview()).tools).toMatchObject([{ tool: { id } }]);
    await office.tools.deleteForGood(id);
    expect((await office.views.overview()).tools).toEqual([]);
    expect(files.names()).toEqual(["tools/Radar"]);
  });

  it("is forgotten with its own Files space alone, and made anew, empty", async () => {
    const [radar = "", bins = ""] = await toolsWithFolders("Radar", "Bins");
    const inCloud = await folderOf(bins);
    files.folders.get(inCloud.folderId)!.place = { filesSpaceId: CLOUD, path: "Kept/Bins" };
    await office.events.publish(new FilesSpaceEntryMoved(NAS, NAS, "Kept", CLOUD, "Kept", BY_ANN));
    const before = await folderOf(radar);

    setting.place = CLOUD_TOOLS;
    await office.events.publish(new FilesSpaceRemoved(NAS, "NAS", BY_ANN));

    await vi.waitFor(async () => {
      const { tools } = await office.views.overview();
      expect(tools.map(({ folder }) => folder.filesSpaceId)).toEqual([CLOUD, CLOUD]);
    });
    expect((await folderOf(bins)).folderId).toBe(inCloud.folderId);
    expect((await folderOf(radar)).folderId).not.toBe(before.folderId);
  });

  it("says its storage is full until it takes a write, and tells its sizes once", async () => {
    const [id = ""] = await toolsWithFolders("Radar");
    await office.events.publish(new FilesSpaceRefusedAsFull(NAS, "NAS", "x", BY_ANN));
    expect((await office.views.ofTool(id)).trouble).toMatchObject({ kind: "full" });
    await office.events.publish(new FilesSpaceWriteSucceeded(NAS));
    expect((await office.views.ofTool(id)).trouble).toBeNull();

    let told = 0;
    office.events.subscribe(ShelfToolFoldersChanged, () => void (told += 1));
    for (let each = 0; each < 3; each++) office.folders.sizeChanged();
    await office.schedule.advanceBy(SIZES_TOLD_MS);
    expect(told).toBe(1);
  });
});

/** A copy that goes on until it is aborted. */
function untilAborted(started: () => void): FilesInMemory["beforeMove"] {
  return (_name, { signal }) => {
    started();
    return new Promise((resolve) => {
      signal.addEventListener("abort", () =>
        resolve({ state: "stayed", why: "Stopped.", unreachable: false, leftBehind: null }),
      );
    });
  };
}

describe("choosing another tools' folder", { timeout: 30_000 }, () => {
  it("moves every tool's folder there, and forgets the move once all are", async () => {
    await toolsWithFolders("Bins", "Radar");
    await choose(CLOUD_TOOLS);
    await moved();

    expect(setting.place).toEqual(CLOUD_TOOLS);
    expect((await office.views.overview()).move).toBeNull();
    expect(await whereabouts()).toEqual([
      ["Bins", "Cloud", null, null],
      ["Radar", "Cloud", null, null],
    ]);
    await choose(CLOUD_TOOLS);
    expect((await office.views.overview()).move).toBeNull();
  });

  it("changes nothing while a storage doesn't answer, or the choice is refused", async () => {
    await toolsWithFolders("Radar");
    files.fail(NAS, "No route to host");
    await expect(choose(CLOUD_TOOLS)).rejects.toThrow("NAS: No route to host");
    files.fail(NAS, null);
    setting.refusal = "It is Radar's Project space.";
    await expect(choose(CLOUD_TOOLS)).rejects.toThrow("Project space");

    expect(setting.place).toEqual(NAS_TOOLS);
    expect(await whereabouts()).toEqual([["Radar", "NAS", null, null]]);
  });

  it("leaves one that can't be moved where it is, and moves the rest from there", async () => {
    await toolsWithFolders("Bins", "Meter", "Radar");
    files.beforeMove = (name) =>
      Promise.resolve(
        name === "Meter"
          ? {
              state: "stayed",
              why: "The disk is broken.",
              unreachable: false,
              leftBehind: { filesSpaceId: CLOUD, path: "tools/Meter", error: "Locked." },
            }
          : undefined,
      );
    await choose(CLOUD_TOOLS);
    await moved();

    const { move, leftovers } = await office.views.overview();
    expect(move).toEqual({ state: "ended", moved: 2, total: 3 });
    expect(await whereabouts()).toContainEqual(["Meter", "NAS", "left", "The disk is broken."]);
    expect(leftovers).toMatchObject([{ toolName: "Meter", path: "tools/Meter", error: "Locked." }]);

    files.leftBehindError = "Still locked.";
    await office.moves.removeLeftover(leftovers[0]!.id, ANN);
    expect((await office.views.overview()).leftovers).toMatchObject([{ error: "Still locked." }]);
    files.leftBehindError = null;
    await office.moves.removeLeftover(leftovers[0]!.id, ANN);
    expect((await office.views.overview()).leftovers).toEqual([]);

    files.beforeMove = () => Promise.resolve(undefined);
    await office.moves.moveTheRest();
    await moved();
    expect(await whereabouts()).toContainEqual(["Meter", "Cloud", null, null]);
  });

  it("never removes a tool's folder that landed where something was left", async () => {
    await toolsWithFolders("Meter");
    const leftBehind = { filesSpaceId: CLOUD, path: "tools/Meter", error: "Locked." };
    files.beforeMove = () =>
      Promise.resolve({ state: "stayed", why: "Broken.", unreachable: false, leftBehind });
    await choose(CLOUD_TOOLS);
    await moved();
    files.beforeMove = () => Promise.resolve(undefined);
    await office.moves.moveTheRest();
    await moved();

    // The store would answer this, were it asked to remove what is there.
    files.leftBehindError = "Asked to remove it.";
    const { leftovers } = await office.views.overview();
    await office.moves.removeLeftover(leftovers[0]!.id, ANN);
    expect((await office.views.overview()).leftovers).toEqual([]);
    expect(await whereabouts()).toEqual([["Meter", "Cloud", null, null]]);
  });

  it("refuses a tool's own folder, whose tool would reach the others' files", async () => {
    await toolsWithFolders("Bins", "Radar");
    const { tools } = await office.views.overview();
    const { filesSpaceId, folderId } = tools[1]!.folder;
    await expect(choose({ filesSpaceId, folderId })).rejects.toThrow("is in the folder of Radar");
    expect(setting.place).toEqual(NAS_TOOLS);
  });

  it("ends when a storage stops answering, and lists a gone folder", async () => {
    const [bins = ""] = await toolsWithFolders("Bins", "Meter", "Radar");
    files.folders.delete((await folderOf(bins)).folderId);
    const why = "NAS: No route to host";
    files.beforeMove = () =>
      Promise.resolve({ state: "stayed", why, unreachable: true, leftBehind: null });
    await choose(CLOUD_TOOLS);
    await moved();

    expect(await whereabouts()).toEqual([
      ["Bins", "NAS", "left", "Its folder is gone."],
      ["Meter", "NAS", "left", why],
      ["Radar", "NAS", "left", why],
    ]);
    files.beforeMove = () => Promise.resolve(undefined);
    // Going back to the first place finds the two left there already.
    await office.folders.makeAnew(bins, ANN);
    await choose(NAS_TOOLS);
    await moved();
    expect(await whereabouts()).toEqual([
      ["Bins", "NAS", null, null],
      ["Meter", "NAS", null, null],
      ["Radar", "NAS", null, null],
    ]);
  });

  it("is cancelled, refuses another meanwhile, and keeps the tool's writes out", async () => {
    const [bins = "", meter = ""] = await toolsWithFolders("Bins", "Meter");
    const gate = office.app.get(FolderWriteGate);
    let finishWrite!: () => void;
    const writing = gate.writing(bins, () => new Promise<void>((done) => (finishWrite = done)));
    const hasStarted = vi.fn<() => void>();
    files.beforeMove = untilAborted(hasStarted);
    await choose(CLOUD_TOOLS);
    await vi.waitFor(async () => {
      await expect(gate.writing(bins, () => Promise.resolve())).rejects.toMatchObject({
        code: "files-read-only",
      });
    });
    expect(hasStarted).not.toHaveBeenCalled();
    finishWrite();
    await writing;
    await vi.waitFor(() => expect(hasStarted).toHaveBeenCalled());
    expect((await office.views.ofTool(bins)).trouble).toEqual({ kind: "being-moved" });
    expect((await office.views.overview()).move).toEqual({ state: "moving", moved: 0, total: 2 });
    await gate.writing(meter, () => Promise.resolve());
    await expect(choose(NAS_TOOLS)).rejects.toThrow("are being moved");
    const during = await aTool("New");
    expect((await folderOf(during)).filesSpaceId).toBe(CLOUD);

    office.moves.cancel();
    await moved();
    expect(await whereabouts()).toEqual([
      ["Bins", "NAS", "left", "Cancelled."],
      ["Meter", "NAS", "left", "Cancelled."],
      ["New", "Cloud", null, null],
    ]);
    await gate.writing(bins, () => Promise.resolve());
  });

  it("leaves the folders for Move the rest when a restart comes as it is set", async () => {
    await toolsWithFolders("Bins", "Meter");
    const hasSet = vi.fn<() => void>();
    vi.spyOn(setting, "set").mockImplementationOnce((choice) => {
      setting.place = choice;
      hasSet();
      return new Promise(() => undefined);
    });
    void choose(CLOUD_TOOLS);
    await vi.waitFor(() => expect(hasSet).toHaveBeenCalled());
    const crashed = office;
    office = await startOffice();
    await office.schedule.advanceBy(0);

    expect(await whereabouts()).toEqual([
      ["Bins", "NAS", "left", "The Office restarted."],
      ["Meter", "NAS", "left", "The Office restarted."],
    ]);
    await office.moves.moveTheRest();
    await moved();
    expect(await whereabouts()).toEqual([
      ["Bins", "Cloud", null, null],
      ["Meter", "Cloud", null, null],
    ]);
    await crashed.app.close();
  });

  it("starts no move when the setting is refused at the last moment", async () => {
    await toolsWithFolders("Radar");
    vi.spyOn(setting, "set").mockRejectedValueOnce(new Error("Overlaps by now."));
    await expect(choose(CLOUD_TOOLS)).rejects.toThrow("Overlaps by now.");
    expect((await office.views.overview()).move).toBeNull();
    expect(await whereabouts()).toEqual([["Radar", "NAS", null, null]]);
  });

  it("settles a move a restart cut before the folder is renamed", async () => {
    const [bins = ""] = await toolsWithFolders("Bins");
    const hasStarted = vi.fn<() => void>();
    files.beforeMove = untilAborted(hasStarted);
    await choose(CLOUD_TOOLS);
    await vi.waitFor(() => expect(hasStarted).toHaveBeenCalled());
    const crashed = office;
    office = await startOffice();
    await office.tools.rename(bins, { name: "Bin days" });
    await office.schedule.runDaily(TOOL_FOLDERS_SETTLE);
    expect(files.names()).toEqual(["tools/Bins"]);

    await office.schedule.advanceBy(0);
    await vi.waitFor(() => expect(files.names()).toEqual(["tools/Bin days"]));
    expect(await folderOf(bins)).toMatchObject({ filesSpaceId: CLOUD, namedAfter: "Bin days" });
    await crashed.app.close();
  });

  it("is ended by a restart, the one under way settled", async () => {
    await toolsWithFolders("Bins", "Meter");
    const hasStarted = vi.fn<() => void>();
    files.beforeMove = untilAborted(hasStarted);
    await choose(CLOUD_TOOLS);
    await vi.waitFor(() => expect(hasStarted).toHaveBeenCalled());
    // The next start finds the database as a crash leaves it, before the first one is closed.
    const crashed = office;
    office = await startOffice();
    await office.schedule.advanceBy(0);

    expect(await whereabouts()).toEqual([
      ["Bins", "Cloud", "moved", null],
      ["Meter", "NAS", "left", "The Office restarted."],
    ]);
    files.beforeMove = () => Promise.resolve(undefined);
    await office.moves.moveTheRest();
    await moved();
    expect(await whereabouts()).toContainEqual(["Meter", "Cloud", null, null]);
    await crashed.app.close();
  });
});
