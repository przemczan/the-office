import { rm } from "node:fs/promises";
import { ANDROID_EMULATOR_OFFICE_ACTIONS } from "@the-office/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { anOfficeToolCall, RUN_EVERY_CALL } from "../../../engine/index.fixtures.js";
import { OfficeToolRegistry, type OfficeToolResult } from "../../../engine/index.js";
import {
  runEnvironmentsTestbed,
  ScriptedContainerRuntime,
  type RunEnvironmentsTestbed,
} from "../../../run-environments/index.fixtures.js";
import { devicesTestbed, HELPER_ENDPOINT, type DevicesTestbed } from "../../devices.fixtures.js";
import { START_WAIT_MS } from "../../domain/android-emulator.js";
import { AndroidEmulatorOfficeActions } from "./android-emulator-office-actions.js";

const TASK_ID = "00000000-0000-4000-8000-00000000d301";
const OTHER_TASK_ID = "00000000-0000-4000-8000-00000000d302";
const ANN = { userId: "user-ann", name: "Ann Lee" };

let testbed: DevicesTestbed<RunEnvironmentsTestbed>;
let registry: OfficeToolRegistry;

beforeEach(async () => {
  const runtime = new ScriptedContainerRuntime();
  testbed = await devicesTestbed(runtime, await runEnvironmentsTestbed(runtime));
  await testbed.addTask(TASK_ID, "Try the app");
  await testbed.addTask(OTHER_TASK_ID, "Fix the sign-in");
  registry = new OfficeToolRegistry();
  new AndroidEmulatorOfficeActions(
    registry,
    testbed.emulators,
    testbed.awaitedEmulators,
    testbed.emulatorLine,
    {
      personInSession: () => Promise.resolve("developer"),
      askedByInSession: () => Promise.resolve(undefined),
    },
  ).onModuleInit();
});

afterEach(async () => {
  await rm(testbed.environments.folder, { recursive: true, force: true });
});

function call(name: string, taskId = TASK_ID): Promise<OfficeToolResult> {
  const [tool] = registry.named([name], RUN_EVERY_CALL);
  if (!tool) throw new Error(`${name} is not registered.`);
  return tool.run(tool.input.parse({ taskId }), anOfficeToolCall("session-1"));
}

const start = (taskId?: string) => call("start_android_emulator", taskId);
const shutDown = (taskId?: string) => call("shut_down_android_emulator", taskId);

async function bootNext(nth = 1): Promise<void> {
  await vi.waitFor(() => expect(testbed.androidEmulators.started).toHaveLength(nth));
  testbed.androidEmulators.started.at(-1)?.boot();
}

describe("Android emulators' Office actions", () => {
  it("are tools of their own group, for a Stage alone", () => {
    expect(registry.actionTools()).toEqual(
      ANDROID_EMULATOR_OFFICE_ACTIONS.map(({ name }) => ({
        name,
        group: "androidEmulators",
        stageOnly: true,
      })),
    );
  });

  it("start one as the person, answering its adb serial once it is Connected", async () => {
    await testbed.environmentStart.start(TASK_ID);
    const answer = start();
    await bootNext();

    const { text, isError } = await answer;

    expect(isError).toBe(false);
    expect(text).toContain(`API 37.2 · Google APIs, adb serial ${HELPER_ENDPOINT}`);
    expect(text).toContain("unless another Android phone is connected too");
    expect(text).toContain(`adb -s ${HELPER_ENDPOINT}`);
    expect(text).toContain("adb reverse");
    const [emulator] = await testbed.repository.listOfTask(TASK_ID);
    expect(emulator?.connectedBy.person).toBe("developer");
    expect(await testbed.taskDevices.linesOf(TASK_ID)).toEqual([
      expect.stringContaining("started by the Role developer"),
    ]);
  });

  it("answer once adb reaches it, so the Agent's next command finds the phone", async () => {
    await testbed.environmentStart.start(TASK_ID);
    const answer = start();
    await bootNext();

    await answer;

    expect(testbed.adb.steps).toContain(`adb connect ${HELPER_ENDPOINT}`);
  });

  it("join the Task's one, started by a user, instead of starting a second", async () => {
    await testbed.environmentStart.start(TASK_ID);
    await testbed.emulators.start(TASK_ID, ANN);
    const answers = Promise.all([start(), start()]);
    await bootNext();

    for (const { text } of await answers) expect(text).toContain(HELPER_ENDPOINT);
    expect(testbed.androidEmulators.started).toHaveLength(1);
  });

  it("answer at once when only the run environment is missing, saying what starts it", async () => {
    const answer = start();
    await bootNext();

    expect((await answer).text).toContain("run_project_command");
  });

  it("answer after 5 minutes with the place in line, which is kept", async () => {
    await testbed.emulators.start(OTHER_TASK_ID, ANN);
    await bootNext();
    let answered: OfficeToolResult | undefined;
    const answer = start().then((result) => (answered = result));
    await vi.waitFor(async () =>
      expect(await testbed.repository.openOfTask(TASK_ID)).toHaveLength(1),
    );
    await vi.waitFor(async () => {
      await testbed.environments.schedule.advanceBy(START_WAIT_MS);
      expect(answered).toBeDefined();
    });

    const { text } = await answer;
    expect(text).toContain("It is number 1 in line. In use by «Fix the sign-in».");
    expect((await testbed.repository.openOfTask(TASK_ID))[0]?.state).toBe("waiting-for-turn");
  });

  it("say why it ended while the call waited", async () => {
    testbed.androidEmulators.startProblem =
      "The emulator's guard didn't hold, so it wasn't started.";

    expect((await start()).text).toContain("The emulator's guard didn't hold");
  });

  it("give Devices' refusals in words", async () => {
    testbed.fireAlarm.on = true;

    expect(await start()).toEqual({ text: "The fire alarm is on.", isError: true });
    expect(await shutDown()).toEqual({
      text: "This Task has no Android emulator.",
      isError: true,
    });
  });

  it("shut the Task's down as the person, and answer the same once it has ended", async () => {
    await testbed.emulators.start(TASK_ID, ANN);

    expect((await shutDown()).isError).toBe(false);
    expect((await shutDown()).isError).toBe(false);

    const [emulator] = await testbed.repository.listOfTask(TASK_ID);
    expect(emulator).toMatchObject({
      disconnectedBecause: "by-user",
      disconnectedBy: { person: "developer" },
    });
  });
});
