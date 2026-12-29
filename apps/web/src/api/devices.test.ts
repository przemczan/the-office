import { describe, expect, it } from "vitest";
import {
  androidEmulatorEventInvalidations,
  deviceEventInvalidations,
  deviceQueries,
} from "./devices.ts";

const occurredAt = "2026-11-20T09:30:00.000Z";

describe("the Android emulators' events", () => {
  it("read the settings, how many are in use and every Task's devices again as a limit changes", () => {
    const type = "android-emulator-settings.changed";

    expect(androidEmulatorEventInvalidations[type]({ type, occurredAt })).toEqual([
      deviceQueries.emulatorSettings().queryKey,
      deviceQueries.emulatorsInUse().queryKey,
      deviceQueries.ofTask("any").queryKey.slice(0, -1),
    ]);
  });

  it("read the Task's devices and how many are in use again as a device changes", () => {
    const event = {
      type: "connected-device.changed",
      occurredAt,
      taskId: "task-1",
      deviceId: "00000000-0000-4000-8000-0000000000e1",
      relayTab: null,
      projectDeviceId: null,
      state: "waiting-for-turn",
    } as const;

    expect(deviceEventInvalidations[event.type](event)).toEqual([
      deviceQueries.ofTask("task-1").queryKey,
      deviceQueries.emulatorsInUse().queryKey,
    ]);
  });
});
