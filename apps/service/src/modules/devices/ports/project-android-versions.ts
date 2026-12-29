import type { AndroidVersionChoice } from "../domain/android-emulator.js";

/** The Android version each Project chooses for its emulators (spec §2.13.1, "The Android version"). */
export abstract class ProjectAndroidVersions {
  abstract choiceOf(projectId: string): Promise<AndroidVersionChoice>;
}
