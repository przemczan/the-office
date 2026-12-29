import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import {
  OfficeToolRegistry,
  type OfficeToolAuthority,
  type OfficeToolResult,
} from "../../../engine/index.js";
import { EmulatorCaptures } from "../../application/emulator-captures.js";
import {
  ConnectedDeviceNotFound,
  ConnectedDeviceRefused,
} from "../../domain/connected-device-refused.js";

const ownTaskId = z
  .uuid()
  .describe("The id of the Task the emulator is for: in a Stage, its own Task.");
/** One plain part of a path, with no extension. */
const fileName = z
  .string()
  .max(80)
  .regex(/^[A-Za-z0-9][A-Za-z0-9 _-]*$/, {
    error: "Give a name of letters, digits, spaces, - and _ only, without an extension.",
  });

const screenshotInput = z.object({
  taskId: ownTaskId,
  name: fileName.describe(
    "What the screen shows, as the file's name without its extension, such as kitchen-on. A file of that name is replaced.",
  ),
});

const recordingInput = z.object({
  taskId: ownTaskId,
  action: z
    .enum(["start", "stop"])
    .describe("start begins a recording; stop ends it and saves it."),
  name: fileName
    .optional()
    .describe(
      "With stop, which needs it: the file's name without its extension, such as kitchen-on. A file of that name is replaced.",
    ),
});

/**
 * The Android emulator's screenshots and recordings for the Agent of its Task (spec §2.13.1, "The
 * Agent's tools"): tools of their own rather than Office actions, as no user takes one.
 */
@Injectable()
export class AndroidEmulatorScreenTools implements OnModuleInit {
  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly captures: EmulatorCaptures,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      name: "take_emulator_screenshot",
      area: "testInstancesAndDevices",
      description:
        "Takes a screenshot of the Task's Android emulator, answers with the picture and saves it as <name>.png in the Task's screenshots folder. List it in your Stage's result to attach it to the Task.",
      input: screenshotInput,
      authority: ruledAsTheEmulator("Take a screenshot of an Android emulator"),
      run: ({ taskId, name }) =>
        answered(async () => {
          const { path, png } = await this.captures.screenshot(taskId, name);
          return {
            text: `Saved ${path}. List ${name}.png in your result's screenshots to attach it to the Task.`,
            isError: false,
            pictures: [{ name: `${name}.png`, mediaType: "image/png", content: png }],
          };
        }),
    });
    this.registry.register({
      name: "record_emulator_screen",
      area: "testInstancesAndDevices",
      description:
        "Records the screen of the Task's Android emulator, for at most 3 minutes: start begins, and stop ends it and saves <name>.mp4 in the Task's screenshots folder. Work the app with adb in between. List the file in your Stage's result to attach it to the Task. A screen an app marks as secure is black in it.",
      input: recordingInput,
      authority: ruledAsTheEmulator("Record an Android emulator's screen"),
      run: ({ taskId, action, name }) =>
        answered(async () => {
          if (action === "start") {
            await this.captures.startRecording(taskId);
            return {
              text: "The screen is being recorded, for at most 3 minutes. Call record_emulator_screen with stop and a name to save it.",
              isError: false,
            };
          }
          if (name === undefined) {
            return { text: "Give the recording a name to stop it and save it.", isError: true };
          }
          const { path, seconds } = await this.captures.stopRecording(taskId, name);
          return {
            text: `Saved ${path}, ${seconds} seconds. List ${name}.mp4 in your result's screenshots to attach it to the Task.`,
            isError: false,
          };
        }),
    });
  }
}

/** Ruled as starting the emulator is, and offered in a Stage alone. */
function ruledAsTheEmulator(title: string): OfficeToolAuthority {
  return {
    group: "androidEmulators",
    title,
    offLimitsToTools: true,
    stageOnly: true,
    subject: (input) => ({
      kind: "task",
      id: (input as { readonly taskId: string }).taskId,
    }),
  };
}

/** Devices' refusals answer the Agent in words it can act on; anything else fails the call. */
async function answered(run: () => Promise<OfficeToolResult>): Promise<OfficeToolResult> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ConnectedDeviceRefused || error instanceof ConnectedDeviceNotFound) {
      return { text: error.message, isError: true };
    }
    throw error;
  }
}
