import type { AuthorityGroup } from "../../people/index.domain.js";

/**
 * The Android emulator's Office tools (spec 2.13.1 › The Agent's tools), by name, with the Authority
 * group that rules each. Devices registers them; Conversations only names them, so it never imports
 * Devices.
 */
export const ANDROID_EMULATOR_TOOL_GROUPS: Readonly<Record<string, AuthorityGroup>> = {
  start_android_emulator: "androidEmulators",
  shut_down_android_emulator: "androidEmulators",
  take_emulator_screenshot: "androidEmulators",
  record_emulator_screen: "androidEmulators",
};

/**
 * The Android emulator's tools an Agent Stage's list holds (spec 2.3.1 › An Agent Stage's Office
 * tools), left out where its person's Authority is Never. No other session has them.
 */
export const ANDROID_EMULATOR_STAGE_TOOLS: readonly string[] = Object.keys(
  ANDROID_EMULATOR_TOOL_GROUPS,
);
