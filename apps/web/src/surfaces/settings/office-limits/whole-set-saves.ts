import {
  useIsMutating,
  useMutation,
  useQueryClient,
  type QueryClient,
  type QueryKey,
  type UseMutationResult,
} from "@tanstack/react-query";
import type {
  AndroidEmulatorSettings,
  RunEnvironmentOfficeLimits,
  RunEnvironmentOfficeLimitsChange,
  TestInstanceSettings,
} from "@the-office/contracts";
import { changeAndroidEmulatorSettings, deviceQueries } from "../../../api/devices.ts";
import {
  changeRunEnvironmentOfficeLimits,
  runEnvironmentOfficeLimitsQuery,
} from "../../../api/run-environments.ts";
import { changeTestInstanceSettings, testInstanceQueries } from "../../../api/test-instances.ts";

// The run environments' limits, the test instances' settings and the Android emulators' are each saved
// whole by one route, while their fields sit on two tabs (how many at once on At once, the rest on
// Services). Each card builds the set it sends from the cache as it is when it
// sends, never from what it drew, so a change in one card can't send the other's fields stale; and
// every card's controls wait while either sends.

/** What PUT takes from what GET gave: a saved fixed number is held to this computer's cores. */
function runEnvironmentChangeOf(
  shown: RunEnvironmentOfficeLimits,
): RunEnvironmentOfficeLimitsChange {
  return {
    runEnvironmentsAtOnce: shown.runEnvironmentsAtOnce,
    cpuLimit: shown.cpuLimit,
    fixedCpus: Math.min(shown.fixedCpus, shown.hostCores),
    memoryMegabytes: shown.memoryMegabytes,
    processes: shown.processes,
  };
}

/** The whole set of run environment limits to send: the cache's, with `changed` over it. */
export function runEnvironmentSetFrom(
  queryClient: QueryClient,
  changed: Partial<RunEnvironmentOfficeLimitsChange>,
): RunEnvironmentOfficeLimitsChange | undefined {
  const cached = queryClient.getQueryData(runEnvironmentOfficeLimitsQuery().queryKey);
  return cached && { ...runEnvironmentChangeOf(cached), ...changed };
}

/** The whole set of test instance settings to send: the cache's, with `changed` over it. */
export function testInstanceSetFrom(
  queryClient: QueryClient,
  changed: Partial<TestInstanceSettings>,
): TestInstanceSettings | undefined {
  const cached = queryClient.getQueryData(testInstanceQueries.settings().queryKey);
  return cached && { ...cached, ...changed };
}

/** Both of the Android emulators' settings to send: the cache's, with `changed` over them. */
export function androidEmulatorSetFrom(
  queryClient: QueryClient,
  changed: Partial<AndroidEmulatorSettings>,
): AndroidEmulatorSettings | undefined {
  const cached = queryClient.getQueryData(deviceQueries.emulatorSettings().queryKey);
  return cached && { ...cached, ...changed };
}

const NOT_READ_YET = "The settings aren't read yet.";

/** A whole-set save, and whether any card is sending this set now. */
export interface WholeSetSave<Change, Saved> {
  readonly saving: UseMutationResult<Saved, Error, Change>;
  readonly busy: boolean;
}

/**
 * Saves one change of a set, the rest as cached when it is sent; busy while any card sends the set
 * read under `queryKey`.
 */
function useWholeSetSave<Whole, Saved>(
  queryKey: QueryKey,
  setFrom: (queryClient: QueryClient, changed: Partial<Whole>) => Whole | undefined,
  send: (set: Whole) => Promise<Saved>,
): WholeSetSave<Partial<Whole>, Saved> {
  const queryClient = useQueryClient();
  const mutationKey = ["save", ...queryKey];
  const saving = useMutation({
    mutationKey,
    mutationFn: (changed: Partial<Whole>) => {
      const set = setFrom(queryClient, changed);
      return set ? send(set) : Promise.reject(new Error(NOT_READ_YET));
    },
    onSuccess: (saved) => queryClient.setQueryData(queryKey, saved),
  });
  return { saving, busy: useIsMutating({ mutationKey }) > 0 };
}

/** Saves one change of the run environments' limits, the rest as cached. */
export function useRunEnvironmentLimitsSave(): WholeSetSave<
  Partial<RunEnvironmentOfficeLimitsChange>,
  RunEnvironmentOfficeLimits
> {
  return useWholeSetSave(
    runEnvironmentOfficeLimitsQuery().queryKey,
    runEnvironmentSetFrom,
    changeRunEnvironmentOfficeLimits,
  );
}

/** Saves one change of the test instances' settings, the rest as cached. */
export function useTestInstanceSettingsSave(): WholeSetSave<
  Partial<TestInstanceSettings>,
  TestInstanceSettings
> {
  return useWholeSetSave(
    testInstanceQueries.settings().queryKey,
    testInstanceSetFrom,
    changeTestInstanceSettings,
  );
}

/** Saves one change of the Android emulators' settings, the other as cached. */
export function useAndroidEmulatorSettingsSave(): WholeSetSave<
  Partial<AndroidEmulatorSettings>,
  AndroidEmulatorSettings
> {
  return useWholeSetSave(
    deviceQueries.emulatorSettings().queryKey,
    androidEmulatorSetFrom,
    changeAndroidEmulatorSettings,
  );
}
