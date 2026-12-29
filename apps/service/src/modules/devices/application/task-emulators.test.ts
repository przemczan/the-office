import { rm } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import { ProjectFeaturesChanged, ProjectRunEnvironmentChanged } from "../../projects/index.js";
import {
  IDLE_STOP_MS,
  NO_MASK,
  runEnvironmentsTestbed,
  ScriptedContainerRuntime,
  type RunEnvironmentsTestbed,
} from "../../run-environments/index.fixtures.js";
import { DEVICE_HELPER_NOT_BUILT, type TaskInWorktree } from "../../run-environments/index.js";
import { AllClearGiven, TaskStateChanged, type TaskState } from "../../work/index.js";
import {
  workstationWith,
  workstationWithoutSdk,
  type ScriptedEmulator,
} from "../adapters/scripted/scripted-android-emulators.js";
import {
  ANDROID_DIDNT_START,
  BOOT_TIMEOUT_MS,
  emulatorInLine,
  FIRE_ALARM_IS_ON,
  SHUT_DOWN_BEFORE_IT_STARTED,
  TASK_NOT_STARTED,
  TASK_PARKED,
  TEST_INSTANCE_STARTS_NO_EMULATOR,
  THE_TASK_HAS_NONE,
  THE_TASK_HAS_ONE,
} from "../domain/android-emulator.js";
import { ConnectedDeviceChanged } from "../domain/connected-device-events.js";
import { ConnectedDeviceNotFound } from "../domain/connected-device-refused.js";
import {
  RUN_ENVIRONMENT_OFF,
  TASK_DONE,
  TASK_DROPPED,
  type ConnectedDevice,
} from "../domain/connected-device.js";
import {
  devicesTestbed,
  HELPER_ENDPOINT,
  PROJECT_ID,
  type DevicesTestbed,
} from "../devices.fixtures.js";
import { EMULATORS_TICK, TaskEmulators } from "./task-emulators.js";

const ANN = { userId: "user-ann", name: "Ann Lee" };
const BEN = { userId: "user-ben", name: "Ben Ode" };
const TASK_ID = "00000000-0000-4000-8000-00000000a001";
const OTHER_TASK_ID = "00000000-0000-4000-8000-00000000a002";
const VERSION = "API 37.2 · Google APIs";

let testbed: DevicesTestbed<RunEnvironmentsTestbed>;
let task: TaskInWorktree;
let otherTask: TaskInWorktree;

beforeEach(async () => {
  const runtime = new ScriptedContainerRuntime();
  testbed = await devicesTestbed(runtime, await runEnvironmentsTestbed(runtime));
  task = await testbed.addTask(TASK_ID, "Try the app");
  otherTask = await testbed.addTask(OTHER_TASK_ID, "Fix the sign-in");
});

afterEach(async () => {
  await rm(testbed.environments.folder, { recursive: true, force: true });
});

function startRunEnvironment(): Promise<void> {
  return testbed.environments.environments.prepare(
    task,
    join(testbed.environments.folder, "prepare.log"),
  );
}

/** The emulator the scripted workstation runs last. */
function lastStarted(): ScriptedEmulator {
  const emulator = testbed.androidEmulators.started.at(-1);
  if (emulator === undefined) throw new Error("No emulator was started.");
  return emulator;
}

async function untilState(id: string, state: ConnectedDevice["state"]): Promise<ConnectedDevice> {
  return vi.waitFor(async () => {
    const device = await testbed.devices.read(id);
    expect(device.state).toBe(state);
    return device;
  });
}

async function startAndBoot(): Promise<{ id: string; emulator: ScriptedEmulator }> {
  const { id } = await testbed.emulators.start(TASK_ID, ANN);
  const emulator = lastStarted();
  emulator.boot();
  await vi.waitFor(async () => {
    expect((await testbed.devices.read(id)).state).not.toBe("starting");
  });
  return { id, emulator };
}

function moveTask(to: TaskState): Promise<void> {
  return testbed.environments.events.publish(new TaskStateChanged(TASK_ID, "in-progress", to));
}

/** The connected devices and the adb serial a command in the Task's run environment gets. */
async function variablesOfACommandIn(of: TaskInWorktree): Promise<Record<string, string>> {
  await testbed.environments.environments.run(of, {
    commandLine: "adb devices",
    environment: { set: [], unset: [], prependPath: [] },
    mask: NO_MASK,
    timeoutMs: 60_000,
    outputFile: join(testbed.environments.folder, "output", of.taskId),
  });
  const execution = testbed.runtime.executions.at(-1);
  const names = [...(execution?.script ?? "").matchAll(/export (\w+)="\$(OFFICE_VARIABLE_\d+)"/g)];
  return Object.fromEntries(
    names.map(([, name, given]) => [name, execution?.variables[given ?? ""] ?? ""]),
  );
}

describe("starting an Android emulator", () => {
  it("is Starting at once, then Connected at the helper's endpoint once Android is up", async () => {
    await startRunEnvironment();

    const starting = await testbed.emulators.start(TASK_ID, ANN);
    expect(starting).toMatchObject({
      kind: "android-emulator",
      name: VERSION,
      state: "starting",
      connectedBy: ANN,
      endpoint: null,
    });
    lastStarted().boot();

    expect(await untilState(starting.id, "connected")).toMatchObject({
      endpoint: HELPER_ENDPOINT,
    });
  });

  it("waits for the run environment while it isn't running, never starting it", async () => {
    const { id } = await startAndBoot();

    expect((await testbed.devices.read(id)).state).toBe("waiting-for-run-environment");
    expect(testbed.runtime.steps).toEqual([]);

    await startRunEnvironment();
    await untilState(id, "connected");
  });

  it("goes on through the run environment's stop, and is Connected again at its next start", async () => {
    await startRunEnvironment();
    const { id, emulator } = await startAndBoot();

    await testbed.environments.schedule.advanceBy(IDLE_STOP_MS);
    await untilState(id, "waiting-for-run-environment");
    expect(emulator.running).toBe(true);

    await startRunEnvironment();
    await untilState(id, "connected");
  });

  it("is told to its own Task's commands alone, as an Android phone", async () => {
    await startRunEnvironment();
    const { id } = await startAndBoot();
    await untilState(id, "connected");

    const own = await variablesOfACommandIn(task);
    expect(JSON.parse(own["OFFICE_CONNECTED_DEVICES"] ?? "")).toEqual([
      { id, kind: "android-emulator", name: VERSION, endpoint: HELPER_ENDPOINT, rfc2217Url: null },
    ]);
    expect(own["ANDROID_SERIAL"]).toBe(HELPER_ENDPOINT);
    expect(await testbed.taskDevices.linesOf(TASK_ID)).toEqual([
      `Android emulator «${VERSION}»: Connected, at ${HELPER_ENDPOINT}; started by Ann Lee`,
    ]);

    const other = await variablesOfACommandIn(otherTask);
    expect(other["OFFICE_CONNECTED_DEVICES"]).toBe("[]");
    expect(other["ANDROID_SERIAL"]).toBeUndefined();
    expect(await testbed.taskDevices.linesOf(OTHER_TASK_ID)).toEqual([]);
  });
});

/** Why a start is refused, having started nothing. */
async function refusal(taskId = TASK_ID, emulators = testbed.emulators): Promise<unknown> {
  const started = testbed.androidEmulators.started.length;
  const error: unknown = await emulators.start(taskId, ANN).then(
    () => undefined,
    (refused: unknown) => refused,
  );
  expect(testbed.androidEmulators.started).toHaveLength(started);
  return error;
}

describe("a start refused in words", () => {
  it("says the Task has one, Starting or running", async () => {
    await testbed.emulators.start(TASK_ID, ANN);

    expect(await refusal()).toMatchObject({ reasons: [THE_TASK_HAS_ONE] });
  });

  it.each([
    ["ready", TASK_NOT_STARTED],
    ["parked", TASK_PARKED],
    ["done", TASK_DONE],
    ["dropped", TASK_DROPPED],
  ] as const)("says so for a Task that is %s", async (state, reason) => {
    const known = testbed.tasks.tasks.get(TASK_ID);
    if (known === undefined) throw new Error("The Task isn't known.");
    testbed.tasks.tasks.set(TASK_ID, { ...known, state });

    expect(await refusal()).toMatchObject({ reasons: [reason] });
  });

  it.each([
    ["done", TASK_DONE],
    ["parked", TASK_PARKED],
  ] as const)("starts none for a Task that is %s as its record is kept", async (state, reason) => {
    const known = testbed.tasks.tasks.get(TASK_ID);
    if (known === undefined) throw new Error("The Task isn't known.");
    const insert = testbed.repository.insert.bind(testbed.repository);
    vi.spyOn(testbed.repository, "insert").mockImplementationOnce(async (device) => {
      // What ends the Task's devices runs before there is a record to find.
      testbed.tasks.tasks.set(TASK_ID, { ...known, state });
      await moveTask(state);
      return insert(device);
    });

    expect(await refusal()).toMatchObject({ reasons: [reason] });
    expect(await testbed.repository.allOpen()).toEqual([]);
    expect((await testbed.emulators.start(OTHER_TASK_ID, ANN)).state).toBe("starting");
  });

  it("starts none when it is shut down as its record is told", async () => {
    testbed.environments.events.subscribe(ConnectedDeviceChanged, async ({ taskId, state }) => {
      if (state === "waiting-for-turn") await testbed.emulators.shutDown(taskId ?? "", BEN);
    });

    expect(await refusal()).toMatchObject({ reasons: [SHUT_DOWN_BEFORE_IT_STARTED] });
  });

  it("says the Run environment is Off, or Connected devices switched off", async () => {
    testbed.deviceFeature.off.add(PROJECT_ID);
    expect(await refusal()).toMatchObject({
      reasons: [`Connected devices are switched off for «${PROJECT_ID}».`],
    });

    testbed.settings.off.add(PROJECT_ID);
    expect(await refusal()).toMatchObject({ reasons: [RUN_ENVIRONMENT_OFF] });
  });

  it("says the fire alarm is on", async () => {
    testbed.fireAlarm.on = true;

    expect(await refusal()).toMatchObject({ reasons: [FIRE_ALARM_IS_ON] });
  });

  it("says what the workstation lacks", async () => {
    const missing = "This workstation can't run an emulator: /dev/kvm is missing.";
    testbed.androidEmulators.has = workstationWithoutSdk(missing);

    expect(await refusal()).toMatchObject({ reasons: [missing] });
  });

  it("says the Office device helper isn't built", async () => {
    vi.spyOn(testbed.helperFiles, "executableFor").mockResolvedValue(undefined);

    expect(await refusal()).toMatchObject({ reasons: [DEVICE_HELPER_NOT_BUILT] });
  });

  it("says a test instance of The Office starts none", async () => {
    const { environments } = testbed;
    const inTestInstance = new TaskEmulators(
      testbed.androidEmulators,
      testbed.devices,
      testbed.repository,
      testbed.tasks,
      testbed.settings,
      testbed.deviceFeature,
      testbed.helperFiles,
      testbed.fireAlarm,
      testbed.emulatorLine,
      testbed.emulatorLimits,
      testbed.androidVersions,
      environments.schedule,
      environments.events,
      new OfficeTestInstance(true),
    );

    expect(await refusal(TASK_ID, inTestInstance)).toMatchObject({
      reasons: [TEST_INSTANCE_STARTS_NO_EMULATOR],
    });
  });

  it("knows no such Task", async () => {
    expect(await refusal("00000000-0000-4000-8000-00000000dead")).toBeInstanceOf(
      ConnectedDeviceNotFound,
    );
  });
});

describe("the end of an Android emulator", () => {
  it("is a user's Shut down, by whoever asks, and a new one can start clean", async () => {
    const { id, emulator } = await startAndBoot();

    expect(await testbed.emulators.shutDown(TASK_ID, BEN)).toMatchObject({
      state: "disconnected",
      disconnectedBecause: "by-user",
      disconnectedBy: BEN,
    });
    expect(emulator.running).toBe(false);

    const next = await testbed.emulators.start(OTHER_TASK_ID, ANN);
    expect(next.id).not.toBe(id);
    expect(lastStarted()).not.toBe(emulator);
  });

  it("is a Shut down while Android boots", async () => {
    const { id } = await testbed.emulators.start(TASK_ID, ANN);

    await testbed.emulators.shutDown(TASK_ID, ANN);

    expect(lastStarted().running).toBe(false);
    expect(await testbed.devices.read(id)).toMatchObject({
      state: "disconnected",
      disconnectedBecause: "by-user",
    });
  });

  it("is no way to disconnect another kind of device", async () => {
    const phone = await testbed.devices.connect(
      TASK_ID,
      { kind: "android-usb", name: "Pixel 9", deviceKey: "18d1:4ee7:ABC123" },
      ANN,
    );

    await expect(testbed.emulators.shutDown(TASK_ID, ANN)).rejects.toMatchObject({
      reasons: [THE_TASK_HAS_NONE],
    });
    expect((await testbed.devices.read(phone.id)).state).not.toBe("disconnected");
  });

  it.each([
    ["done", "task-ended"],
    ["dropped", "task-ended"],
    ["parked", "task-parked"],
  ] as const)("comes as its Task is %s", async (state, because) => {
    const { id, emulator } = await startAndBoot();

    await moveTask(state);

    expect((await testbed.devices.read(id)).disconnectedBecause).toBe(because);
    expect(emulator.running).toBe(false);
  });

  it("isn't a Decision's or a Pause's wait", async () => {
    const { id, emulator } = await startAndBoot();

    await moveTask("waiting-on-you");
    await moveTask("paused");

    expect((await testbed.devices.read(id)).state).toBe("waiting-for-run-environment");
    expect(emulator.running).toBe(true);
  });

  it("leaves a phone connected as the Task is Parked", async () => {
    const phone = await testbed.devices.connect(
      TASK_ID,
      { kind: "android-usb", name: "Pixel 9", deviceKey: "18d1:4ee7:ABC123" },
      ANN,
    );

    await moveTask("parked");

    expect((await testbed.devices.read(phone.id)).state).not.toBe("disconnected");
  });

  it("comes as the Run environment is turned Off, or Connected devices switched off", async () => {
    const { id, emulator } = await startAndBoot();
    await testbed.environments.events.publish(
      new ProjectRunEnvironmentChanged(PROJECT_ID, "off", []),
    );
    expect((await testbed.devices.read(id)).disconnectedBecause).toBe("run-environment-turned-off");
    expect(emulator.running).toBe(false);

    const next = await startAndBoot();
    await testbed.environments.events.publish(
      new ProjectFeaturesChanged(PROJECT_ID, {
        "connected-devices": false,
        "test-targets": true,
        "github-issues": true,
        "run-environment": true,
        actions: true,
      }),
    );
    expect((await testbed.devices.read(next.id)).disconnectedBecause).toBe(
      "connected-devices-switched-off",
    );
    expect(next.emulator.running).toBe(false);
  });

  it("is an error when it stops by itself, in its own words, whether Android was up or not", async () => {
    const why = "The emulator stopped by itself. Its log ends: FATAL | Not enough memory";
    const booting = await testbed.emulators.start(TASK_ID, ANN);
    lastStarted().end(why);
    expect(await untilState(booting.id, "disconnected")).toMatchObject({
      disconnectedBecause: "error",
      problem: why,
    });

    const { id, emulator } = await startAndBoot();
    emulator.end(why);
    expect(await untilState(id, "disconnected")).toMatchObject({ problem: why });
  });

  it("is an error when Android isn't up after 3 minutes", async () => {
    const { id } = await testbed.emulators.start(TASK_ID, ANN);
    await new Promise((resolve) => setImmediate(resolve));

    await testbed.environments.schedule.advanceBy(BOOT_TIMEOUT_MS);

    expect(await untilState(id, "disconnected")).toMatchObject({
      disconnectedBecause: "error",
      problem: ANDROID_DIDNT_START,
    });
    expect(lastStarted().running).toBe(false);
  });

  it("is an error when it can't be started, and holds the place no longer", async () => {
    testbed.androidEmulators.startProblem = "spawn setpriv ENOENT";
    const { id } = await testbed.emulators.start(TASK_ID, ANN);
    expect(await untilState(id, "disconnected")).toMatchObject({
      disconnectedBecause: "error",
      problem: "spawn setpriv ENOENT",
    });

    testbed.androidEmulators.startProblem = undefined;
    expect((await testbed.emulators.start(OTHER_TASK_ID, ANN)).state).toBe("starting");
  });
});

describe("a restart of The Office", () => {
  it("sweeps the workstation and ends the open records as it starts", async () => {
    const { id } = await startAndBoot();

    // The testbed swept once as it started.
    await testbed.emulators.sweep();

    expect(testbed.androidEmulators.sweeps).toBe(2);
    expect(await testbed.devices.read(id)).toMatchObject({
      state: "disconnected",
      disconnectedBecause: "office-restarted",
    });
  });

  it("gives turns again after a sweep that failed", async () => {
    await testbed.emulators.beforeApplicationShutdown();
    vi.spyOn(testbed.androidEmulators, "sweep").mockRejectedValueOnce(new Error("Disk gone."));

    await expect(testbed.emulators.sweep()).rejects.toThrow("Disk gone.");

    expect(await testbed.emulators.start(TASK_ID, ANN)).toMatchObject({ state: "starting" });
  });

  it("shuts each down as the service stops", async () => {
    const { id, emulator } = await startAndBoot();

    await testbed.emulators.beforeApplicationShutdown();

    expect(emulator.running).toBe(false);
    expect((await testbed.devices.read(id)).disconnectedBecause).toBe("office-restarted");
  });
});

const GB = 1024 ** 3;

function tick(): Promise<void> {
  return testbed.environments.schedule.runRepeating(EMULATORS_TICK);
}

/** The turn as the Task page shows it; undefined for one that doesn't wait. */
async function turnOf(id: string) {
  const device = await testbed.devices.read(id);
  return (await testbed.emulatorLine.nowOf([device])).get(id)?.turn;
}

describe("a turn", () => {
  it("is waited for past the limit, and comes by itself as the one before is shut down", async () => {
    await startAndBoot();
    const second = await testbed.emulators.start(OTHER_TASK_ID, BEN);

    expect(second.state).toBe("waiting-for-turn");
    expect(await turnOf(second.id)).toEqual({
      place: 1,
      waitsFor: { kind: "emulators", tasks: [{ id: TASK_ID, title: "Try the app" }] },
    });
    expect(testbed.androidEmulators.started).toHaveLength(1);

    await testbed.emulators.shutDown(TASK_ID, ANN);

    await untilState(second.id, "starting");
    expect(testbed.androidEmulators.started).toHaveLength(2);
  });

  it("goes to one of two asked for at once", async () => {
    const both = await Promise.all([
      testbed.emulators.start(TASK_ID, ANN),
      testbed.emulators.start(OTHER_TASK_ID, BEN),
    ]);

    const states = await Promise.all(
      both.map(async ({ id }) => (await testbed.devices.read(id)).state),
    );
    expect(states.toSorted()).toEqual(["starting", "waiting-for-turn"]);
    expect(testbed.androidEmulators.started).toHaveLength(1);
  });

  it("comes in the order asked for, a place freed as one leaves the line", async () => {
    const thirdTask = "00000000-0000-4000-8000-00000000a003";
    await testbed.addTask(thirdTask, "Third");
    const { schedule } = testbed.environments;
    schedule.setTime(new Date("2026-12-29T10:00:00Z"));
    await testbed.emulators.start(TASK_ID, ANN);
    await schedule.advanceBy(1000);
    const second = await testbed.emulators.start(OTHER_TASK_ID, ANN);
    await schedule.advanceBy(1000);
    const third = await testbed.emulators.start(thirdTask, ANN);
    expect((await turnOf(third.id))?.place).toBe(2);

    await testbed.emulators.shutDown(OTHER_TASK_ID, BEN);
    expect((await turnOf(third.id))?.place).toBe(1);

    await testbed.emulators.shutDown(TASK_ID, BEN);
    await untilState(third.id, "starting");
    expect((await testbed.devices.read(second.id)).disconnectedBecause).toBe("by-user");
  });

  it.each(["done", "dropped", "parked"] as const)(
    "is no longer waited for once its Task is %s",
    async (state) => {
      await testbed.emulators.start(OTHER_TASK_ID, ANN);
      const { id } = await testbed.emulators.start(TASK_ID, ANN);

      await moveTask(state);

      expect((await testbed.devices.read(id)).state).toBe("disconnected");
      expect(await testbed.emulatorLine.inUse()).toEqual({ inUse: 1, waiting: 0 });
    },
  );

  it("comes as the limit is raised, and lowering it shuts none down", async () => {
    await testbed.emulators.start(TASK_ID, ANN);
    const second = await testbed.emulators.start(OTHER_TASK_ID, ANN);

    await testbed.emulatorLimits.change({ emulatorsAtOnce: 2, idleMinutes: 15 });
    await untilState(second.id, "starting");

    await testbed.emulatorLimits.change({ emulatorsAtOnce: 1, idleMinutes: 15 });
    expect(await testbed.emulatorLine.inUse()).toEqual({ inUse: 2, waiting: 0 });
  });

  it.each([
    ["memory", { freeMemoryBytes: 3.29 * GB }, { neededGb: 6, freeGb: 3.2 }],
    ["disk", { freeDiskBytes: 5 * GB }, { neededGb: 8, freeGb: 5 }],
  ] as const)("waits for enough %s, and comes once it is free", async (kind, short, words) => {
    const enough = testbed.androidEmulators.hasRoom;
    testbed.androidEmulators.hasRoom = { ...enough, ...short };
    const { id } = await testbed.emulators.start(TASK_ID, ANN);
    expect(await turnOf(id)).toEqual({ place: 1, waitsFor: { kind, ...words } });

    testbed.androidEmulators.hasRoom = enough;
    await tick();

    expect((await testbed.devices.read(id)).state).toBe("starting");
  });

  it("isn't given under the fire alarm, and comes with the all clear", async () => {
    await startAndBoot();
    const { id } = await testbed.emulators.start(OTHER_TASK_ID, ANN);
    testbed.fireAlarm.on = true;
    await testbed.emulators.shutDown(TASK_ID, ANN);
    await tick();
    expect(await turnOf(id)).toEqual({ place: 1, waitsFor: { kind: "all-clear" } });

    testbed.fireAlarm.on = false;
    await testbed.environments.events.publish(new AllClearGiven([], [], [], new Date()));

    await untilState(id, "starting");
  });

  it("starts the version its Project chooses by then, or ends in words when that is gone", async () => {
    await startAndBoot();
    const { id } = await testbed.emulators.start(OTHER_TASK_ID, ANN);
    testbed.androidVersions.chosen.set(PROJECT_ID, "API 36 · Google APIs");
    await testbed.emulators.shutDown(TASK_ID, ANN);
    expect(await untilState(id, "starting")).toMatchObject({ name: "API 36 · Google APIs" });
    expect(lastStarted().version.name).toBe("API 36 · Google APIs");

    const third = await testbed.emulators.start(TASK_ID, ANN);
    testbed.androidEmulators.has = workstationWith("37.2");
    await testbed.emulators.shutDown(OTHER_TASK_ID, ANN);
    expect(await untilState(third.id, "disconnected")).toMatchObject({
      disconnectedBecause: "error",
      problem: `API 36 · Google APIs isn't installed on this workstation any more. Choose another under ${PROJECT_ID}'s Devices.`,
    });
  });

  it("is told again only when its place or its wait changed", async () => {
    await startAndBoot();
    const { id } = await testbed.emulators.start(OTHER_TASK_ID, ANN);
    let told = 0;
    testbed.environments.events.subscribe(ConnectedDeviceChanged, ({ deviceId }) => {
      if (deviceId === id) told += 1;
    });

    await tick();
    expect(told).toBe(0);

    testbed.fireAlarm.on = true;
    await tick();
    expect(told).toBe(1);
  });
});

describe("Activity's open devices", () => {
  it("have the place of one in line, and nothing it waits for while its turn is being given", async () => {
    const { device } = emulatorInLine({
      id: "00000000-0000-4000-8000-00000000b001",
      taskId: TASK_ID,
      projectId: PROJECT_ID,
      androidVersion: VERSION,
      startedBy: ANN,
      startedAt: new Date(),
    });
    await testbed.repository.insert(device);

    expect(await testbed.openDevices.open()).toEqual([
      expect.objectContaining({ id: device.id, turn: { place: 1, waitsFor: null } }),
    ]);
  });
});

describe("the Idle time", () => {
  const MINUTE = 60_000;

  it("shuts down one never used, 15 minutes after Android was up", async () => {
    const { schedule } = testbed.environments;
    schedule.setTime(new Date("2026-12-29T10:00:00Z"));
    const { id, emulator } = await startAndBoot();

    await schedule.advanceBy(14 * MINUTE);
    await tick();
    expect(emulator.running).toBe(true);

    await schedule.advanceBy(MINUTE);
    await tick();
    expect((await testbed.devices.read(id)).disconnectedBecause).toBe("not-used");
    expect(emulator.running).toBe(false);
  });

  it("counts from its last use, which it keeps, and lets the next in line start", async () => {
    const { schedule } = testbed.environments;
    schedule.setTime(new Date("2026-12-29T10:00:00Z"));
    const { id, emulator } = await startAndBoot();
    const next = await testbed.emulators.start(OTHER_TASK_ID, ANN);

    await schedule.advanceBy(10 * MINUTE);
    const usedAt = schedule.now();
    emulator.usedAt = usedAt;
    await schedule.advanceBy(10 * MINUTE);
    await tick();
    const used = await testbed.devices.read(id);
    expect(used.emulator?.usedAt).toEqual(usedAt);
    expect((await testbed.emulatorLine.nowOf([used])).get(id)?.shutsDownAt).toEqual(
      new Date(usedAt.getTime() + 15 * MINUTE),
    );

    await schedule.advanceBy(5 * MINUTE);
    await tick();
    expect((await testbed.devices.read(id)).disconnectedBecause).toBe("not-used");
    expect((await testbed.devices.read(next.id)).state).toBe("starting");
  });
});
