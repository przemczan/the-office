import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { sql, type SQL } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import {
  connectingDevice,
  deviceBaudRateSet,
  deviceConnected,
  deviceDisconnected,
  deviceNoticed,
  deviceRoundTripMeasured,
  heldDevice,
  type ConnectedDevice,
  type DeviceConnector,
  type RunHolder,
} from "../../domain/connected-device.js";
import { ConnectedDeviceChanged } from "../../domain/connected-device-events.js";
import { emulatorInLine } from "../../domain/android-emulator.js";
import { PostgresConnectedDeviceRepository } from "./postgres-connected-device-repository.js";

let app: INestApplication;
let repository: PostgresConnectedDeviceRepository;
let database: Database;

beforeAll(async () => {
  ({ app } = await startTestApplication({
    database: true,
    providers: [PostgresConnectedDeviceRepository],
  }));
  repository = app.get(PostgresConnectedDeviceRepository);
  database = app.get(DATABASE);
});

afterAll(async () => {
  await app.close();
});

/** The constraint that refused the statement; undefined when it ran. */
async function constraintRefusing(statement: SQL): Promise<string | undefined> {
  try {
    await database.execute(statement);
    return undefined;
  } catch (error) {
    const cause: unknown = error instanceof Error ? (error.cause ?? error) : error;
    return typeof cause === "object" && cause !== null && "constraint" in cause
      ? String(cause.constraint)
      : String(error);
  }
}

/** A device of this test's own Task and Project, under a key no other file's rows hold. */
function aDevice(taskId: string, deviceKey: string, at: Date, projectId = "shop"): ConnectedDevice {
  return connectingDevice({
    id: randomUUID(),
    taskId,
    projectId,
    kind: "android-usb",
    name: "Pixel 9",
    deviceKey,
    connectedBy: { userId: "user-ann", name: "Ann Lee" },
    connectedAt: at,
  }).device;
}

describe("PostgresConnectedDeviceRepository", () => {
  it("refuses a second open record with the same device key, answering the one that holds it", async () => {
    const key = `usb:${randomUUID()}`;
    const first = aDevice(randomUUID(), key, new Date("2004-01-01T10:00:00Z"));
    const second = aDevice(randomUUID(), key, new Date("2004-01-01T10:01:00Z"));

    expect(await repository.insert(first)).toEqual({});
    expect(await repository.insert(second)).toEqual({ heldBy: first });
    expect(await repository.find(second.id)).toBeUndefined();
  });

  it("takes the same device key again once the record holding it is Disconnected", async () => {
    const key = `usb:${randomUUID()}`;
    const taskId = randomUUID();
    const first = aDevice(taskId, key, new Date("2004-01-02T10:00:00Z"));
    await repository.insert(first);
    await repository.update(first.id, (device) =>
      deviceDisconnected(device, { because: "tab-closed", at: new Date("2004-01-02T10:05:00Z") }),
    );

    const again = aDevice(taskId, key, new Date("2004-01-02T10:06:00Z"));
    expect(await repository.insert(again)).toEqual({});

    expect((await repository.listOfTask(taskId)).map(({ id }) => id)).toEqual([again.id, first.id]);
    expect((await repository.openOfTask(taskId)).map(({ id }) => id)).toEqual([again.id]);
  });

  it("keeps a change, lists the open ones of a Project and of all, and skips a change to nothing", async () => {
    const projectId = `project-${randomUUID()}`;
    const device = aDevice(
      randomUUID(),
      `usb:${randomUUID()}`,
      new Date("2004-01-03T10:00:00Z"),
      projectId,
    );
    await repository.insert(device);

    const changed = await repository.update(device.id, (kept) =>
      deviceConnected(kept, "127.0.0.1:41234"),
    );
    expect(changed?.device.state).toBe("connected");
    expect(
      await repository.update(device.id, (kept) => deviceConnected(kept, "127.0.0.1:41234")),
    ).toBeUndefined();
    expect(await repository.find(device.id)).toEqual({
      ...device,
      state: "connected",
      everConnected: true,
      endpoint: "127.0.0.1:41234",
    });

    expect((await repository.openOfProject(projectId)).map(({ id }) => id)).toEqual([device.id]);
    expect((await repository.allOpen()).map(({ id }) => id)).toContain(device.id);
  });

  it("keeps the Project device a lent record came from, and finds the open one naming it", async () => {
    const projectDeviceId = randomUUID();
    const lent = connectingDevice({
      id: randomUUID(),
      taskId: randomUUID(),
      projectId: "shop",
      projectDeviceId,
      kind: "serial-usb",
      name: "Arduino Uno",
      deviceKey: `usb:${randomUUID()}`,
      connectedBy: { userId: "user-ann", name: "Ann Lee" },
      connectedAt: new Date("2004-01-05T10:00:00Z"),
    }).device;
    const own = aDevice(randomUUID(), `usb:${randomUUID()}`, new Date("2004-01-05T10:01:00Z"));
    await repository.insert(lent);
    await repository.insert(own);

    expect(await repository.find(lent.id)).toEqual(lent);
    expect((await repository.find(own.id))?.projectDeviceId).toBeNull();
    expect(await repository.openOfProjectDevice(projectDeviceId)).toEqual(lent);

    await repository.update(lent.id, (device) =>
      deviceDisconnected(device, { because: "by-user", at: new Date("2004-01-05T10:05:00Z") }),
    );
    expect(await repository.openOfProjectDevice(projectDeviceId)).toBeUndefined();
    expect((await repository.find(lent.id))?.projectDeviceId).toBe(projectDeviceId);
  });

  it("keeps a serial board's RFC 2217 address, baud rate, round trip and notice", async () => {
    const device = {
      ...aDevice(randomUUID(), `usb:${randomUUID()}`, new Date("2004-01-04T10:00:00Z")),
      kind: "serial-usb" as const,
    };
    await repository.insert(device);
    expect(await repository.find(device.id)).toMatchObject({
      rfc2217Url: null,
      baudRate: null,
      roundTripMs: null,
      notice: null,
    });

    await repository.update(device.id, (kept) =>
      deviceConnected(kept, "/dev/ttyACM0", kept.name, "rfc2217://127.0.0.1:2217"),
    );
    await repository.update(device.id, (kept) => deviceBaudRateSet(kept, 115_200));
    await repository.update(device.id, (kept) => deviceRoundTripMeasured(kept, 312));
    await repository.update(device.id, (kept) => deviceNoticed(kept, "port-busy"));

    expect(await repository.find(device.id)).toEqual({
      ...device,
      state: "connected",
      everConnected: true,
      endpoint: "/dev/ttyACM0",
      rfc2217Url: "rfc2217://127.0.0.1:2217",
      baudRate: 115_200,
      roundTripMs: 312,
      notice: "port-busy",
    });
  });

  it("keeps a run's hold with its holder, name, relay tab and whether it was ever Connected", async () => {
    const holders: RunHolder[] = [
      { kind: "action-run", actionRunId: randomUUID(), name: "Install on my phone" },
      { kind: "test-instance", testInstanceId: randomUUID(), name: "Install on a device" },
    ];
    for (const holder of holders) {
      const { device } = heldDevice({
        id: randomUUID(),
        runHolder: holder,
        projectId: "shop",
        projectDeviceId: randomUUID(),
        kind: "android-usb",
        name: "Pixel 9",
        deviceKey: `usb:${randomUUID()}`,
        relayTab: randomUUID(),
        connectedBy: { userId: "user-ann", name: "Ann Lee" },
        connectedAt: new Date("2004-01-06T10:00:00Z"),
      });
      await repository.insert(device);

      expect(await repository.find(device.id)).toEqual(device);
      expect(device).toMatchObject({ taskId: null, everConnected: false });
      await repository.update(device.id, (kept) => deviceConnected(kept, "127.0.0.1:41234"));
      await repository.update(device.id, (kept) =>
        deviceDisconnected(kept, { because: "run-ended", at: new Date("2004-01-06T10:05:00Z") }),
      );
      expect(await repository.find(device.id)).toMatchObject({
        runHolder: holder,
        everConnected: true,
        state: "disconnected",
        disconnectedBecause: "run-ended",
      });
    }
  });

  it("refuses a record with no holder, or with two", async () => {
    const device = aDevice(randomUUID(), `usb:${randomUUID()}`, new Date("2004-01-07T10:00:00Z"));
    await repository.insert(device);

    expect(
      await constraintRefusing(
        sql`update connected_devices set task_id = null where id = ${device.id}`,
      ),
    ).toBe("connected_devices_one_holder");
    expect(
      await constraintRefusing(
        sql`update connected_devices set action_run_id = ${randomUUID()} where id = ${device.id}`,
      ),
    ).toBe("connected_devices_one_holder");
    expect((await repository.find(device.id))?.taskId).toBe(device.taskId);
  });
});

function anEmulator(
  taskId: string,
  at: Date,
  startedBy: DeviceConnector = { userId: "user-ann", name: "Ann Lee" },
  projectId = "shop",
): ConnectedDevice {
  return emulatorInLine({
    id: randomUUID(),
    taskId,
    projectId,
    androidVersion: "API 37.2 · Google APIs",
    startedBy,
    startedAt: at,
  }).device;
}

async function rowsOf(table: SQL, id: string): Promise<number> {
  const { rows } = await database.execute(sql`select id from ${table} where id = ${id}`);
  return rows.length;
}

const idsOf = (devices: readonly ConnectedDevice[]) => devices.map(({ id }) => id);

describe("PostgresConnectedDeviceRepository with Android emulators", () => {
  it("keeps one in android_emulators alone, and reads it back whole", async () => {
    const emulator = anEmulator(randomUUID(), new Date("2005-01-01T10:00:00Z"));

    expect(await repository.insert(emulator)).toEqual({});

    expect(await rowsOf(sql`android_emulators`, emulator.id)).toBe(1);
    expect(await rowsOf(sql`connected_devices`, emulator.id)).toBe(0);
    expect(await repository.find(emulator.id)).toEqual(emulator);
    expect(await repository.openOfTask(emulator.taskId ?? "")).toEqual([emulator]);
  });

  it("reads back when it entered its state, was up and was last used", async () => {
    const emulator = anEmulator(randomUUID(), new Date("2005-01-02T09:00:00Z"));
    await repository.insert(emulator);
    const times = {
      stateSince: new Date("2005-01-02T09:01:00Z"),
      bootedAt: new Date("2005-01-02T09:02:00Z"),
      usedAt: new Date("2005-01-02T09:03:00Z"),
    };

    await repository.update(emulator.id, (device) => ({
      device: { ...device, emulator: times },
      event: new ConnectedDeviceChanged(device.taskId, device.id),
    }));

    expect((await repository.find(emulator.id))?.emulator).toEqual(times);
  });

  it("reads back who started it, a person of The Office or a user", async () => {
    for (const startedBy of [
      { userId: "user-ann", name: "Dana", person: "developer" },
      { userId: "user-ann", name: "Ann Lee" },
    ]) {
      const emulator = anEmulator(randomUUID(), new Date("2005-01-02T10:00:00Z"), startedBy);
      await repository.insert(emulator);

      expect((await repository.find(emulator.id))?.connectedBy).toEqual(startedBy);
    }
  });

  it("lists it among the Task's other devices by when each started", async () => {
    const taskId = randomUUID();
    const projectId = `project-${randomUUID()}`;
    const phone = (at: string) => aDevice(taskId, `usb:${randomUUID()}`, new Date(at), projectId);
    const older = phone("2005-01-03T10:00:00Z");
    const emulator = anEmulator(taskId, new Date("2005-01-03T10:01:00Z"), undefined, projectId);
    const newer = phone("2005-01-03T10:02:00Z");
    for (const device of [newer, emulator, older]) await repository.insert(device);
    const oldestFirst = [older.id, emulator.id, newer.id];

    expect(idsOf(await repository.listOfTask(taskId))).toEqual(oldestFirst.toReversed());
    expect(idsOf(await repository.openOfTask(taskId))).toEqual(oldestFirst);
    expect(idsOf(await repository.openOfProject(projectId))).toEqual(oldestFirst);
    expect(idsOf(await repository.allOpen()).filter((id) => oldestFirst.includes(id))).toEqual(
      oldestFirst,
    );
  });

  it("keeps its connection, and why it was shut down and by whom", async () => {
    const taskId = randomUUID();
    const emulator = anEmulator(taskId, new Date("2005-01-04T10:00:00Z"));
    await repository.insert(emulator);

    await repository.update(emulator.id, (kept) => deviceConnected(kept, "127.0.0.1:41234"));
    expect(await repository.find(emulator.id)).toEqual({
      ...emulator,
      state: "connected",
      endpoint: "127.0.0.1:41234",
    });

    const at = new Date("2005-01-04T10:05:00Z");
    const by = { userId: "user-ann", name: "Ann Lee" };
    await repository.update(emulator.id, (kept) =>
      deviceDisconnected(kept, { because: "by-user", by, at }),
    );
    expect(await repository.find(emulator.id)).toEqual({
      ...emulator,
      state: "disconnected",
      disconnectedBecause: "by-user",
      disconnectedBy: by,
      disconnectedAt: at,
    });
    expect(await repository.openOfTask(taskId)).toEqual([]);
    expect(idsOf(await repository.listOfTask(taskId))).toEqual([emulator.id]);
    expect(idsOf(await repository.allOpen())).not.toContain(emulator.id);
  });

  it("keeps the problem of one that ended as error", async () => {
    const emulator = anEmulator(randomUUID(), new Date("2005-01-05T10:00:00Z"));
    await repository.insert(emulator);

    await repository.update(emulator.id, (kept) =>
      deviceDisconnected(kept, {
        because: "error",
        problem: "Android didn't start within 3 minutes.",
        at: new Date("2005-01-05T10:03:00Z"),
      }),
    );

    expect(await repository.find(emulator.id)).toMatchObject({
      disconnectedBecause: "error",
      problem: "Android didn't start within 3 minutes.",
    });
  });

  it("refuses a second open one for a Task, answering the first, until that one is shut down", async () => {
    const taskId = randomUUID();
    const first = anEmulator(taskId, new Date("2005-01-06T10:00:00Z"));
    const second = anEmulator(taskId, new Date("2005-01-06T10:01:00Z"));
    await repository.insert(first);

    expect(await repository.insert(second)).toEqual({ heldBy: first });
    expect(await repository.find(second.id)).toBeUndefined();

    await repository.update(first.id, (kept) =>
      deviceDisconnected(kept, { because: "task-parked", at: new Date("2005-01-06T10:02:00Z") }),
    );
    expect(await repository.insert(second)).toEqual({});
    expect(idsOf(await repository.listOfTask(taskId))).toEqual([second.id, first.id]);
  });
});
