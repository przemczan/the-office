import { rm } from "node:fs/promises";
import type { INestApplication } from "@nestjs/common";
import {
  ANDROID_EMULATORS_IN_USE_PATH,
  androidEmulatorsInUseSchema,
  androidEmulatorWorkstationPath,
  androidEmulatorWorkstationSchema,
  connectedDeviceListSchema,
  connectedDeviceSchema,
  shutDownEmulatorPath,
  taskDevicesPath,
  taskEmulatorPath,
} from "@the-office/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../test/test-application.js";
import { EventsModule } from "../../platform/events/events.module.js";
import { EventStreamModule } from "../../platform/websocket/event-stream.module.js";
import {
  devicesForTests,
  DevicesForTests,
} from "../../platform/websocket/event-stream.fixtures.js";
import {
  runEnvironmentsTestbed,
  ScriptedContainerRuntime,
  type RunEnvironmentsTestbed,
} from "../run-environments/index.fixtures.js";
import { AndroidEmulatorOfficeActionsController } from "./adapters/http/android-emulator-office-actions.controller.js";
import { AndroidEmulatorOfficeActions } from "./adapters/office-actions/android-emulator-office-actions.js";
import { AndroidEmulatorsController } from "./adapters/http/android-emulators.controller.js";
import { workstationWithoutSdk } from "./adapters/scripted/scripted-android-emulators.js";
import { DevicesController } from "./adapters/http/devices.controller.js";
import { AwaitedEmulators } from "./application/awaited-emulators.js";
import { SessionPeople } from "./ports/session-people.js";
import { OfficeToolRegistry } from "../engine/index.js";
import { ConnectedDevices } from "./application/connected-devices.js";
import { EmulatorLine } from "./application/emulator-line.js";
import { TaskEmulators } from "./application/task-emulators.js";
import { devicesTestbed, PROJECT_ID, type DevicesTestbed } from "./devices.fixtures.js";

const TASK_ID = "00000000-0000-4000-8000-00000000e001";
const OTHER_TASK_ID = "00000000-0000-4000-8000-00000000e002";
const NO_SUCH_ID = "00000000-0000-4000-8000-00000000dead";
const VERSION = "API 37.2 · Google APIs";

let app: INestApplication;
let url: string;
let cookie: string;
let testbed: DevicesTestbed<RunEnvironmentsTestbed>;

beforeEach(async () => {
  const runtime = new ScriptedContainerRuntime();
  testbed = await devicesTestbed(runtime, await runEnvironmentsTestbed(runtime));
  await testbed.addTask(TASK_ID, "Try the app");
  await testbed.addTask(OTHER_TASK_ID, "Fix the sign-in");
  ({ app, url } = await startTestApplication({
    imports: [EventsModule, EventStreamModule, devicesForTests()],
    requestAccess: "guarded",
    controllers: [
      AndroidEmulatorsController,
      AndroidEmulatorOfficeActionsController,
      DevicesController,
    ],
    providers: [
      { provide: ConnectedDevices, useValue: testbed.devices },
      { provide: EmulatorLine, useValue: testbed.emulatorLine },
      { provide: TaskEmulators, useValue: testbed.emulators },
      { provide: AwaitedEmulators, useValue: testbed.awaitedEmulators },
      { provide: SessionPeople, useValue: {} },
      OfficeToolRegistry,
      AndroidEmulatorOfficeActions,
    ],
  }));
  cookie = app.get(DevicesForTests).signIn("browser");
});

afterEach(async () => {
  await app.close();
  await rm(testbed.environments.folder, { recursive: true, force: true });
});

async function ask(
  method: "GET" | "POST",
  path: string,
  headers: Record<string, string> = { cookie },
): Promise<{ status: number; body: unknown }> {
  const response = await fetch(`${url}/api${path}`, { method, headers });
  return { status: response.status, body: await response.json() };
}

describe("the Android emulator's routes", () => {
  it("say what the workstation has, or lacks", async () => {
    const has = await ask("GET", androidEmulatorWorkstationPath());
    expect(androidEmulatorWorkstationSchema.parse(has.body)).toMatchObject({
      version: VERSION,
      missing: null,
      versions: [VERSION, "API 36 · Google APIs"],
      memoryGb: 32,
    });

    const missing = "No Android SDK was found on this workstation.";
    testbed.androidEmulators.has = workstationWithoutSdk(missing);
    const lacks = await ask("GET", androidEmulatorWorkstationPath());
    expect(androidEmulatorWorkstationSchema.parse(lacks.body)).toMatchObject({
      version: null,
      missing,
      versions: [],
      checks: [{ what: "sdk", found: null, missing }],
    });
  });

  it("say the version a Project chose, or that it is gone", async () => {
    testbed.androidVersions.chosen.set(PROJECT_ID, "API 36 · Google APIs");
    const path = androidEmulatorWorkstationPath(PROJECT_ID);
    expect((await ask("GET", path)).body).toMatchObject({ version: "API 36 · Google APIs" });

    testbed.androidVersions.chosen.set(PROJECT_ID, "API 30 · Google APIs");
    expect((await ask("GET", path)).body).toMatchObject({
      version: null,
      missing: `API 30 · Google APIs isn't installed on this workstation any more. Choose another under ${PROJECT_ID}'s Devices.`,
    });
  });

  it("start one for the Task, list it with its devices, and shut it down", async () => {
    const started = await ask("POST", taskEmulatorPath(TASK_ID));
    expect(started.status).toBe(201);
    const emulator = connectedDeviceSchema.parse(started.body);
    expect(emulator).toMatchObject({
      kind: "android-emulator",
      name: VERSION,
      state: "starting",
      connectedBy: { userId: "user", name: "Ann Lee" },
    });
    const listed = await ask("GET", taskDevicesPath(TASK_ID));
    expect(connectedDeviceListSchema.parse(listed.body).devices).toEqual([emulator]);

    const shutDown = await ask("POST", shutDownEmulatorPath(TASK_ID));
    expect(shutDown.status).toBe(200);
    expect(connectedDeviceSchema.parse(shutDown.body)).toMatchObject({
      state: "disconnected",
      disconnectedBecause: "by-user",
    });
  });

  it("put a second one in line, saying its place and whose emulator it waits for", async () => {
    await ask("POST", taskEmulatorPath(TASK_ID));

    const second = await ask("POST", taskEmulatorPath(OTHER_TASK_ID));

    expect(second.status).toBe(201);
    expect(connectedDeviceSchema.parse(second.body)).toMatchObject({
      state: "waiting-for-turn",
      emulator: {
        turn: {
          place: 1,
          waitsFor: { kind: "emulators", tasks: [{ id: TASK_ID, title: "Try the app" }] },
        },
      },
    });
    const inUse = await ask("GET", ANDROID_EMULATORS_IN_USE_PATH);
    expect(androidEmulatorsInUseSchema.parse(inUse.body)).toEqual({ inUse: 1, waiting: 1 });
  });

  it("answer 404 for a Task or an emulator there is none of, and 401 to nobody signed in", async () => {
    expect((await ask("POST", taskEmulatorPath(NO_SUCH_ID))).status).toBe(404);
    expect((await ask("POST", shutDownEmulatorPath(NO_SUCH_ID))).status).toBe(404);
    expect((await ask("POST", taskEmulatorPath(TASK_ID), {})).status).toBe(401);
    expect(testbed.androidEmulators.started).toEqual([]);
  });
});
