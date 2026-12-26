import { mkdtemp, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../test/test-database.js";
import { FIRST_CLAUDE_CODE_ENGINE } from "../../engine/index.js";
import { ownProjectsQueue } from "../adapters/postgres/postgres-queue-repository.fixtures.js";
import type { WindowReading } from "../domain/cap-waits.js";
import { ANN_LEE } from "../domain/work.fixtures.js";
import { AccountWindowsForTests } from "../ports/work-ports.fixtures.js";
import { startWorkApplication, type WorkApplication } from "../work-application.fixtures.js";
import { FreeDesks } from "./free-desks.js";
import { OfficeLimits } from "./office-limits.js";
import { OwnCapHolds } from "./own-cap-holds.js";
import { RoutineTasks } from "./routine-tasks.js";
import { TaskService } from "./task-service.js";

const ENGINE = FIRST_CLAUDE_CODE_ENGINE.id;
const HALF = { fiveHour: 50, sevenDay: 80, dailyCap: 50 };
const TO_GO_ON = { underWay: false, pastCaps: false };
const UNDER_WAY = { underWay: true, pastCaps: false };

let officeData: string;
let database: FreshTestDatabase;
let work: WorkApplication;
let projectId: string;

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-experiment-room-"));
  database = await freshTestDatabase();
});

afterAll(async () => {
  await rm(officeData, { recursive: true, force: true });
  await database.drop();
});

beforeEach(async () => {
  projectId = `project-${randomUUID()}`;
  work = await startWorkApplication(
    officeData,
    [ownProjectsQueue(() => [projectId])],
    database.url,
  );
});

afterEach(async () => {
  await work.app.close();
});

function hoursAhead(hours: number): Date {
  return new Date(Date.now() + hours * 3_600_000);
}

function read(fiveHour: WindowReading, sevenDay: number): void {
  work.app.get(AccountWindowsForTests).reading = {
    readAt: new Date(),
    fiveHour,
    sevenDay: { percentUsed: sevenDay, resetsAt: hoursAhead(48) },
  };
}

describe("OwnCapHolds", () => {
  it("holds a start at the cap, and work under way only past it", async () => {
    const holds = work.app.get(OwnCapHolds);
    const resetsAt = hoursAhead(3);
    read({ percentUsed: 50, resetsAt }, 10);

    expect(await holds.holdOn(ENGINE, HALF, TO_GO_ON)).toEqual({
      kind: "cap",
      words: "Usage cap (50% of the 5-hour window)",
      until: resetsAt,
      nextReset: resetsAt,
    });
    expect(await holds.holdOn(ENGINE, HALF, UNDER_WAY)).toBeUndefined();

    read({ percentUsed: 51, resetsAt }, 10);
    expect(await holds.holdOn(ENGINE, HALF, UNDER_WAY)).toMatchObject({ kind: "cap" });
    expect(await holds.holdOn(ENGINE, HALF, { underWay: false, pastCaps: true })).toBeUndefined();
  });

  it("holds until the last of the caps passed resets, naming the first reset too", async () => {
    const resetsAt = hoursAhead(3);
    read({ percentUsed: 60, resetsAt }, 85);

    const hold = await work.app.get(OwnCapHolds).holdOn(ENGINE, HALF, TO_GO_ON);

    expect(hold).toMatchObject({
      words: "Usage cap (80% of the 7-day window)",
      nextReset: resetsAt,
    });
  });

  it("no longer holds once the window it read has reset", async () => {
    read({ percentUsed: 90, resetsAt: hoursAhead(-1) }, 10);

    expect(await work.app.get(OwnCapHolds).holdOn(ENGINE, HALF, TO_GO_ON)).toBeUndefined();
  });

  it("leaves the engine's own caps to hold it at 100%", async () => {
    const holds = work.app.get(OwnCapHolds);
    const everything = { fiveHour: 100, sevenDay: 100, dailyCap: 100 };
    read({ percentUsed: 85, resetsAt: hoursAhead(3) }, 10);
    expect(await holds.holdOn(ENGINE, everything, TO_GO_ON)).toBeUndefined();

    read({ percentUsed: 95, resetsAt: hoursAhead(3) }, 10);
    expect(await holds.holdOn(ENGINE, everything, TO_GO_ON)).toMatchObject({
      words: `${FIRST_CLAUDE_CODE_ENGINE.name}'s 5-hour window cap (90%)`,
    });
  });

  it("holds it for a used-up window even when a user let it past the caps", async () => {
    const until = hoursAhead(2);
    work.app.get(AccountWindowsForTests).usedUp.set(ENGINE, { window: "five-hour", until });

    const hold = await work.app
      .get(OwnCapHolds)
      .holdOn(ENGINE, HALF, { underWay: false, pastCaps: true });

    expect(hold).toEqual({ kind: "used-up", words: "Usage window used up (5-hour window)", until });
  });
});

describe("FreeDesks", () => {
  it("names the Task that took the last desk, and tells as it does and as it leaves", async () => {
    const desks = work.app.get(FreeDesks);
    const changed = vi.fn<() => void>();
    desks.onChange(changed);
    await work.app.get(OfficeLimits).changeOfficeWideLimit(1);
    expect(await desks.takenBy()).toBeUndefined();
    changed.mockClear();

    const taskId = randomUUID();
    await work.app.get(RoutineTasks).open({
      id: taskId,
      task: { title: "Updates", description: "", projectId, priority: "normal", kind: "chore" },
      pipelineId: "quick-fix",
      written: { plan: { plan: "Update them." }, definitionOfDone: ["Tests pass."] },
      autoMode: true,
      run: {
        routineId: randomUUID(),
        title: "Updates",
        number: 1,
        publishing: "waits-for-you",
        usageCap: HALF,
      },
      confirmedBy: ANN_LEE,
    });
    await vi.waitFor(async () =>
      expect(await desks.takenBy()).toEqual({ taskId, title: "Updates" }),
    );
    expect(changed).toHaveBeenCalled();
    changed.mockClear();

    await work.app.get(TaskService).drop(taskId, ANN_LEE);

    expect(await desks.takenBy()).toBeUndefined();
    expect(changed).toHaveBeenCalled();
  });
});
