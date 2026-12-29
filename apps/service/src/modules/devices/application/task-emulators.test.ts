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
import { TaskStateChanged, type TaskState } from "../../work/index.js";
import type { ScriptedEmulator } from "../adapters/scripted/scripted-android-emulators.js";
import {
  ANDROID_DIDNT_START,
  BOOT_TIMEOUT_MS,
  FIRE_ALARM_IS_ON,
  SHUT_DOWN_BEFORE_IT_STARTED,
  TASK_NOT_STARTED,
  TASK_PARKED,
  TEST_INSTANCE_STARTS_NO_EMULATOR,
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
import { TaskEmulators } from "./task-emulators.js";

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
      `Android emulator «${VERSION}»: Connected, at ${HELPER_ENDPOINT}`,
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

  it("names the other Task whose emulator runs, as only one does at a time", async () => {
    await testbed.emulators.start(TASK_ID, ANN);

    expect(await refusal(OTHER_TASK_ID)).toMatchObject({
      reasons: [
        "An Android emulator already runs for the Task «Try the app», and only one runs at a time.",
      ],
      otherTask: { id: TASK_ID, title: "Try the app" },
    });
  });

  it("lets one of two asked for at once through", async () => {
    const both = await Promise.allSettled([
      testbed.emulators.start(TASK_ID, ANN),
      testbed.emulators.start(OTHER_TASK_ID, BEN),
    ]);

    expect(both.map(({ status }) => status).toSorted()).toEqual(["fulfilled", "rejected"]);
    expect(testbed.androidEmulators.started).toHaveLength(1);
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
    testbed.environments.events.subscribe(ConnectedDeviceChanged, async ({ deviceId, state }) => {
      if (state === "starting") await testbed.emulators.shutDown(deviceId, BEN);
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
    testbed.androidEmulators.has = { missing };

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

    expect(await testbed.emulators.shutDown(id, BEN)).toMatchObject({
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

    await testbed.emulators.shutDown(id, ANN);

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

    await expect(testbed.emulators.shutDown(phone.id, ANN)).rejects.toBeInstanceOf(
      ConnectedDeviceNotFound,
    );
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

    await testbed.emulators.sweep();

    expect(testbed.androidEmulators.sweeps).toBe(1);
    expect(await testbed.devices.read(id)).toMatchObject({
      state: "disconnected",
      disconnectedBecause: "office-restarted",
    });
  });

  it("shuts each down as the service stops", async () => {
    const { id, emulator } = await startAndBoot();

    await testbed.emulators.beforeApplicationShutdown();

    expect(emulator.running).toBe(false);
    expect((await testbed.devices.read(id)).disconnectedBecause).toBe("office-restarted");
  });
});
