import { rm } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { anOfficeToolCall, RUN_EVERY_CALL } from "../../../engine/index.fixtures.js";
import { OfficeToolRegistry, type OfficeToolResult } from "../../../engine/index.js";
import {
  runEnvironmentsTestbed,
  ScriptedContainerRuntime,
  type RunEnvironmentsTestbed,
} from "../../../run-environments/index.fixtures.js";
import { devicesTestbed, type DevicesTestbed } from "../../devices.fixtures.js";
import { RECORDING_LIMIT_SECONDS } from "../../domain/android-emulator.js";
import { SCRIPTED_SCREEN } from "../scripted/scripted-android-emulators.js";
import { AndroidEmulatorScreenTools } from "./android-emulator-screen-tools.js";

const TASK_ID = "00000000-0000-4000-8000-00000000d401";
const ANN = { userId: "user-ann", name: "Ann Lee" };

let testbed: DevicesTestbed<RunEnvironmentsTestbed>;
let registry: OfficeToolRegistry;

beforeEach(async () => {
  const runtime = new ScriptedContainerRuntime();
  testbed = await devicesTestbed(runtime, await runEnvironmentsTestbed(runtime));
  await testbed.addTask(TASK_ID, "Try the app");
  registry = new OfficeToolRegistry();
  new AndroidEmulatorScreenTools(registry, testbed.emulatorCaptures).onModuleInit();
});

afterEach(async () => {
  await rm(testbed.environments.folder, { recursive: true, force: true });
});

function call(name: string, input: Record<string, string>): Promise<OfficeToolResult> {
  const [tool] = registry.named([name], RUN_EVERY_CALL);
  if (!tool) throw new Error(`${name} is not registered.`);
  return tool.run(tool.input.parse({ taskId: TASK_ID, ...input }), anOfficeToolCall("session-1"));
}

const screenshot = (name: string) => call("take_emulator_screenshot", { name });
const stop = (name?: string) =>
  call("record_emulator_screen", { action: "stop", ...(name !== undefined && { name }) });

/** A recording's start waits a moment to see that Android records. */
async function start(): Promise<OfficeToolResult> {
  let answered: OfficeToolResult | undefined;
  const answer = call("record_emulator_screen", { action: "start" }).then(
    (result) => (answered = result),
  );
  await vi.waitFor(async () => {
    await testbed.environments.schedule.advanceBy(2_000);
    expect(answered).toBeDefined();
  });
  return answer;
}

async function connected(): Promise<void> {
  await testbed.environmentStart.start(TASK_ID);
  await testbed.emulators.start(TASK_ID, ANN);
  await vi.waitFor(() => expect(testbed.androidEmulators.started).toHaveLength(1));
  testbed.androidEmulators.started[0]?.boot();
  await vi.waitFor(async () =>
    expect((await testbed.emulators.openOf(TASK_ID))?.state).toBe("connected"),
  );
}

async function recordingSince(): Promise<Date | undefined> {
  const emulator = await testbed.emulators.openOf(TASK_ID);
  if (emulator === undefined) return undefined;
  return (await testbed.emulatorLine.nowOf([emulator])).get(emulator.id)?.recordingSince;
}

describe("the Android emulator's screen tools", () => {
  it("are of the emulator's group, for a Stage alone", () => {
    expect(registry.actionTools()).toEqual(
      ["take_emulator_screenshot", "record_emulator_screen"].map((name) => ({
        name,
        group: "androidEmulators",
        stageOnly: true,
      })),
    );
  });

  it("save a screenshot, answer with the picture, and count it as use", async () => {
    await connected();

    const { text, isError, pictures } = await screenshot("kitchen-on");

    expect(isError).toBe(false);
    expect(text).toContain(".office/screenshots/kitchen-on.png");
    expect(pictures?.[0]?.content).toEqual(SCRIPTED_SCREEN);
    expect(testbed.captureFiles.saved.get("kitchen-on.png")).toEqual(SCRIPTED_SCREEN);
    expect((await testbed.emulators.openOf(TASK_ID))?.emulator?.usedAt).toBeInstanceOf(Date);
  });

  it.each(["../escape", "a/b", ".hidden", "kitchen.png", ""])(
    "take no name that isn't one plain part: %j",
    (name) => {
      expect(() => screenshot(name)).toThrow("Give a name of letters, digits");
    },
  );

  it("say what is missing without an emulator, or before it is Connected", async () => {
    expect(await screenshot("home")).toMatchObject({
      text: "This Task has no Android emulator.",
      isError: true,
    });
    await testbed.emulators.start(TASK_ID, ANN);
    expect((await screenshot("home")).text).toContain("isn't Connected");
    expect((await call("record_emulator_screen", { action: "start" })).isError).toBe(true);
  });

  it("record until stopped, then save the video", async () => {
    await connected();

    expect((await start()).isError).toBe(false);
    expect(await recordingSince()).toBeInstanceOf(Date);
    expect((await stop()).text).toContain("a name");
    const { text } = await stop("kitchen-on");

    expect(text).toContain(".office/screenshots/kitchen-on.mp4");
    expect(testbed.captureFiles.saved.get("kitchen-on.mp4")).toEqual(testbed.adb.recording);
    expect(testbed.adb.steps.join("\n")).toContain("pkill -INT screenrecord");
    expect(await recordingSince()).toBeUndefined();
    expect((await stop("again")).text).toContain("Nothing is being recorded");
  });

  it("keep a recording Android's limit ended until it is saved", async () => {
    await connected();
    await start();
    await testbed.environments.schedule.advanceBy((RECORDING_LIMIT_SECONDS - 10) * 1000);
    testbed.adb.endRecording();
    await vi.waitFor(async () => expect(await recordingSince()).toBeUndefined());

    expect((await start()).text).toContain("isn't saved yet");
    expect((await stop("long")).isError).toBe(false);
    expect(testbed.adb.steps.join("\n")).not.toContain("pkill");
  });

  it("say why Android doesn't record, and let the next one start", async () => {
    await connected();
    testbed.adb.recordProblem = "ERROR: unable to configure video codec";
    expect((await start()).text).toContain("unable to configure video codec");
    testbed.adb.recordProblem = undefined;
    expect((await start()).isError).toBe(false);
  });

  it("save no file of a recording that was cut off", async () => {
    await connected();
    await start();
    testbed.adb.recording = Buffer.from("cat: no such file");

    expect((await stop("cut")).text).toContain("cut off");
    expect(testbed.captureFiles.saved.size).toBe(0);
  });
});

describe("a Stage's message", () => {
  it("says an emulator can be started only where one could be", async () => {
    expect(await testbed.emulators.couldStartFor(TASK_ID)).toBe(true);
    testbed.settings.off.add("shop");
    expect(await testbed.emulators.couldStartFor(TASK_ID)).toBe(false);
  });

  it("says nothing of one while the Office device helper isn't built", async () => {
    vi.spyOn(testbed.helperFiles, "executableFor").mockResolvedValue(undefined);

    expect(await testbed.emulators.couldStartFor(TASK_ID)).toBe(false);
  });
});
