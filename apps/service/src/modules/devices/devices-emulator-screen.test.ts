import { rm } from "node:fs/promises";
import type { INestApplication } from "@nestjs/common";
import {
  EMULATOR_SCREEN_ENDED_CLOSE_CODE,
  EMULATOR_SCREEN_LOST_MS,
  EMULATOR_SCREEN_STILL_MS,
  emulatorScreenPath,
} from "@the-office/contracts";
import { WebSocket as WsClient } from "ws";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startTestApplication } from "../../../test/test-application.js";
import { EventsModule } from "../../platform/events/events.module.js";
import { Schedule } from "../../platform/schedule/schedule.js";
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
import {
  SCRIPTED_SCREEN,
  type ScriptedEmulator,
} from "./adapters/scripted/scripted-android-emulators.js";
import { EmulatorScreenRoute } from "./adapters/websocket/emulator-screen-route.js";
import { EmulatorScreens } from "./application/emulator-screens.js";
import { devicesTestbed, type DevicesTestbed } from "./devices.fixtures.js";

const ANN = { userId: "user-ann", name: "Ann Lee" };
const TASK_ID = "00000000-0000-4000-8000-00000000c001";
const NO_SUCH_ID = "00000000-0000-4000-8000-00000000dead";
const HOME = Buffer.from(SCRIPTED_SCREEN);
const [ONE, TWO, THREE] = ["one", "two", "three"].map((name) => Buffer.from(name)) as [
  Buffer,
  Buffer,
  Buffer,
];
const NOTHING_CHANGED = Buffer.alloc(0);

let app: INestApplication;
let port: number;
let testbed: DevicesTestbed<RunEnvironmentsTestbed>;
const clients: WsClient[] = [];

beforeEach(async () => {
  const runtime = new ScriptedContainerRuntime();
  testbed = await devicesTestbed(runtime, await runEnvironmentsTestbed(runtime));
  await testbed.addTask(TASK_ID, "Try the app");
  ({ app, port } = await startTestApplication({
    imports: [EventsModule, EventStreamModule, devicesForTests()],
    requestAccess: "guarded",
    providers: [
      { provide: EmulatorScreens, useValue: testbed.emulatorScreens },
      { provide: Schedule, useValue: testbed.environments.schedule },
      EmulatorScreenRoute,
    ],
    overrides: [{ provide: Schedule, useValue: testbed.environments.schedule }],
  }));
});

afterEach(async () => {
  for (const client of clients.splice(0)) client.terminate();
  await app.close();
  await rm(testbed.environments.folder, { recursive: true, force: true });
});

async function started(): Promise<ScriptedEmulator> {
  await testbed.emulators.start(TASK_ID, ANN);
  return testbed.androidEmulators.started.at(-1)!;
}

async function booted(): Promise<ScriptedEmulator> {
  const emulator = await started();
  emulator.boot();
  await vi.waitFor(async () =>
    expect((await testbed.devices.read(emulator.id)).state).toBe("waiting-for-run-environment"),
  );
  return emulator;
}

interface Watching {
  readonly socket: WsClient;
  readonly messages: Buffer[];
  readonly closed: Promise<number>;
}

/** Another signed-in browser on the screen, which answers each message only when told to. */
function watch(id: string, answers = true): Watching {
  const cookie = app.get(DevicesForTests).signIn(`browser-${clients.length}`);
  const socket = new WsClient(`ws://localhost:${port}${emulatorScreenPath(id)}`, {
    headers: { cookie },
  });
  clients.push(socket);
  const messages: Buffer[] = [];
  socket.on("message", (data: Buffer) => {
    messages.push(data);
    if (answers) socket.send("");
  });
  const closed = new Promise<number>((resolve) => socket.on("close", resolve));
  return { socket, messages, closed };
}

const expectMessages = ({ messages }: Watching, expected: readonly Buffer[]) =>
  vi.waitFor(() => expect(messages).toEqual(expected));

describe("an emulator's screen", () => {
  it("comes at once, then as it changes, from one stream for all who watch", async () => {
    const emulator = await booted();
    const first = watch(emulator.id);
    await expectMessages(first, [HOME]);

    emulator.show(ONE);
    await expectMessages(first, [HOME, ONE]);
    const second = watch(emulator.id);

    await expectMessages(second, [ONE]);
    expect(emulator.screenFollowers.size).toBe(1);
  });

  it("is read only while someone watches, and watching isn't use", async () => {
    const emulator = await booted();
    expect(emulator.screenFollowers.size).toBe(0);
    const [first, second] = [watch(emulator.id), watch(emulator.id)];
    await Promise.all([expectMessages(first, [HOME]), expectMessages(second, [HOME])]);

    first.socket.close();
    await first.closed;
    emulator.show(ONE);
    await expectMessages(second, [HOME, ONE]);
    second.socket.close();

    await vi.waitFor(() => expect(emulator.screenFollowers.size).toBe(0));
    expect(emulator.usedAt).toBeUndefined();
    await expectMessages(watch(emulator.id), [ONE]);
  });

  it("skips to the newest picture for a browser that is slow to answer", async () => {
    const emulator = await booted();
    const slow = watch(emulator.id, false);
    await expectMessages(slow, [HOME]);

    for (const png of [ONE, TWO, THREE]) emulator.show(png);
    slow.socket.send("");

    await vi.waitFor(() => expect(slow.messages).toEqual([HOME, THREE]));
  });

  it("says that nothing changed, and drops a browser that stopped answering", async () => {
    const emulator = await booted();
    const watching = watch(emulator.id, false);
    await expectMessages(watching, [HOME]);
    watching.socket.send("");
    // The answer has arrived once a picture shown after it does.
    emulator.show(ONE);
    await expectMessages(watching, [HOME, ONE]);
    const { schedule } = testbed.environments;

    watching.socket.send("");
    await vi.waitFor(async () => {
      await schedule.advanceBy(EMULATOR_SCREEN_STILL_MS);
      expect(watching.messages).toEqual([HOME, ONE, NOTHING_CHANGED]);
    });
    await schedule.advanceBy(EMULATOR_SCREEN_LOST_MS);

    expect(await watching.closed).not.toBe(EMULATOR_SCREEN_ENDED_CLOSE_CODE);
    expect(emulator.screenFollowers.size).toBe(0);
  });

  it("closes as ended when the emulator is shut down", async () => {
    const emulator = await booted();
    const watching = watch(emulator.id);
    await expectMessages(watching, [HOME]);

    await testbed.emulators.shutDown(emulator.id, ANN);

    expect(await watching.closed).toBe(EMULATOR_SCREEN_ENDED_CLOSE_CODE);
  });

  it("closes to be tried again when only its screen was lost", async () => {
    const emulator = await booted();
    const watching = watch(emulator.id);
    await expectMessages(watching, [HOME]);

    emulator.loseScreen();

    expect(await watching.closed).not.toBe(EMULATOR_SCREEN_ENDED_CLOSE_CODE);
    await expectMessages(watch(emulator.id), [HOME]);
  });

  it("isn't there for an emulator still booting, ended or unknown", async () => {
    const booting = await started();
    expect(await watch(booting.id).closed).toBe(EMULATOR_SCREEN_ENDED_CLOSE_CODE);

    await testbed.emulators.shutDown(booting.id, ANN);
    for (const id of [booting.id, NO_SUCH_ID, "none"]) {
      expect(await watch(id).closed).toBe(EMULATOR_SCREEN_ENDED_CLOSE_CODE);
    }
  });

  it("isn't shown to a browser that isn't signed in", async () => {
    const emulator = await booted();
    const socket = new WsClient(`ws://localhost:${port}${emulatorScreenPath(emulator.id)}`);
    clients.push(socket);

    const refused = await new Promise<string>((resolve) =>
      socket.on("error", ({ message }) => resolve(message)),
    );

    expect(refused).toContain("401");
    expect(emulator.screenFollowers.size).toBe(0);
  });
});
