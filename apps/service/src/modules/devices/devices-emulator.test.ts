import { rm } from "node:fs/promises";
import type { INestApplication } from "@nestjs/common";
import {
  ANDROID_EMULATOR_WORKSTATION_PATH,
  androidEmulatorWorkstationSchema,
  connectDeviceRefusalSchema,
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
import { AndroidEmulatorsController } from "./adapters/http/android-emulators.controller.js";
import { DevicesController } from "./adapters/http/devices.controller.js";
import { ConnectedDevices } from "./application/connected-devices.js";
import { TaskEmulators } from "./application/task-emulators.js";
import { devicesTestbed, type DevicesTestbed } from "./devices.fixtures.js";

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
    controllers: [AndroidEmulatorsController, DevicesController],
    providers: [
      { provide: ConnectedDevices, useValue: testbed.devices },
      { provide: TaskEmulators, useValue: testbed.emulators },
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
    const has = await ask("GET", ANDROID_EMULATOR_WORKSTATION_PATH);
    expect(androidEmulatorWorkstationSchema.parse(has.body)).toEqual({
      version: VERSION,
      missing: null,
    });

    testbed.androidEmulators.has = { missing: "No Android SDK was found on this workstation." };
    const lacks = await ask("GET", ANDROID_EMULATOR_WORKSTATION_PATH);
    expect(androidEmulatorWorkstationSchema.parse(lacks.body)).toEqual({
      version: null,
      missing: "No Android SDK was found on this workstation.",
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

    const shutDown = await ask("POST", shutDownEmulatorPath(emulator.id));
    expect(shutDown.status).toBe(200);
    expect(connectedDeviceSchema.parse(shutDown.body)).toMatchObject({
      state: "disconnected",
      disconnectedBecause: "by-user",
    });
  });

  it("refuse a second one, naming the Task whose emulator runs", async () => {
    await ask("POST", taskEmulatorPath(TASK_ID));

    const refused = await ask("POST", taskEmulatorPath(OTHER_TASK_ID));

    expect(refused.status).toBe(409);
    expect(connectDeviceRefusalSchema.parse(refused.body).otherTask).toEqual({
      id: TASK_ID,
      title: "Try the app",
    });
  });

  it("answer 404 for a Task or an emulator there is none of, and 401 to nobody signed in", async () => {
    expect((await ask("POST", taskEmulatorPath(NO_SUCH_ID))).status).toBe(404);
    expect((await ask("POST", shutDownEmulatorPath(NO_SUCH_ID))).status).toBe(404);
    expect((await ask("POST", taskEmulatorPath(TASK_ID), {})).status).toBe(401);
    expect(testbed.androidEmulators.started).toEqual([]);
  });
});
