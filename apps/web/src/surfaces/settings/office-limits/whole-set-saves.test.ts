import { QueryClient } from "@tanstack/react-query";
import {
  DEFAULT_TEST_INSTANCE_SETTINGS,
  type RunEnvironmentOfficeLimits,
} from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { deviceQueries } from "../../../api/devices.ts";
import { runEnvironmentOfficeLimitsQuery } from "../../../api/run-environments.ts";
import { testInstanceQueries } from "../../../api/test-instances.ts";
import {
  androidEmulatorSetFrom,
  runEnvironmentSetFrom,
  testInstanceSetFrom,
} from "./whole-set-saves.ts";

const LIMITS: RunEnvironmentOfficeLimits = {
  runEnvironmentsAtOnce: 2,
  cpuLimit: "fixed",
  fixedCpus: 12,
  memoryMegabytes: 4096,
  processes: 1024,
  hostCores: 8,
  automatic: { checksCpus: 6, otherServicesCpus: 2 },
};

describe("a whole-set save", () => {
  it("sends the run environments' limits as cached when sent, with the one change", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(runEnvironmentOfficeLimitsQuery().queryKey, LIMITS);
    // Another card saved meanwhile: its answer is in the cache.
    queryClient.setQueryData(runEnvironmentOfficeLimitsQuery().queryKey, {
      ...LIMITS,
      memoryMegabytes: 8192,
    });

    expect(runEnvironmentSetFrom(queryClient, { runEnvironmentsAtOnce: 3 })).toEqual({
      runEnvironmentsAtOnce: 3,
      cpuLimit: "fixed",
      fixedCpus: 8,
      memoryMegabytes: 8192,
      processes: 1024,
    });
  });

  it("sends the test instances' settings as cached when sent, with the one change", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(testInstanceQueries.settings().queryKey, {
      ...DEFAULT_TEST_INSTANCE_SETTINGS,
      firstProxyPort: 5000,
      lastProxyPort: 5009,
    });

    expect(testInstanceSetFrom(queryClient, { testInstancesAtOnce: 4 })).toEqual({
      ...DEFAULT_TEST_INSTANCE_SETTINGS,
      testInstancesAtOnce: 4,
      firstProxyPort: 5000,
      lastProxyPort: 5009,
    });
  });

  it("sends both of the Android emulators' settings, the other as cached when sent", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(deviceQueries.emulatorSettings().queryKey, {
      emulatorsAtOnce: 3,
      idleMinutes: 15,
    });

    expect(androidEmulatorSetFrom(queryClient, { idleMinutes: 20 })).toEqual({
      emulatorsAtOnce: 3,
      idleMinutes: 20,
    });
  });

  it("sends nothing before the set is read", () => {
    const queryClient = new QueryClient();

    expect(runEnvironmentSetFrom(queryClient, { processes: 512 })).toBeUndefined();
    expect(testInstanceSetFrom(queryClient, { idleMinutes: 30 })).toBeUndefined();
    expect(androidEmulatorSetFrom(queryClient, { idleMinutes: 30 })).toBeUndefined();
  });
});
