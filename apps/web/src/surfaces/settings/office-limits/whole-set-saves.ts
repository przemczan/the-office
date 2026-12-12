import {
  useIsMutating,
  useMutation,
  useQueryClient,
  type QueryClient,
  type UseMutationResult,
} from "@tanstack/react-query";
import type {
  RunEnvironmentOfficeLimits,
  RunEnvironmentOfficeLimitsChange,
  TestInstanceSettings,
} from "@the-office/contracts";
import {
  changeRunEnvironmentOfficeLimits,
  runEnvironmentOfficeLimitsQuery,
} from "../../../api/run-environments.ts";
import { changeTestInstanceSettings, testInstanceQueries } from "../../../api/test-instances.ts";

// The run environments' limits and the test instances' settings are each saved whole by one route,
// while their fields sit on two tabs (Run environments at once and Test instances at once on At
// once, the rest on Services). Each card builds the set it sends from the cache as it is when it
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

const NOT_READ_YET = "The settings aren't read yet.";

/** A whole-set save, and whether any card is sending this set now. */
export interface WholeSetSave<Change, Saved> {
  readonly saving: UseMutationResult<Saved, Error, Change>;
  readonly busy: boolean;
}

const RUN_ENVIRONMENT_SAVE = ["save", ...runEnvironmentOfficeLimitsQuery().queryKey];
const TEST_INSTANCE_SAVE = ["save", ...testInstanceQueries.settings().queryKey];

/** Saves one change of the run environments' limits, the rest as cached. */
export function useRunEnvironmentLimitsSave(): WholeSetSave<
  Partial<RunEnvironmentOfficeLimitsChange>,
  RunEnvironmentOfficeLimits
> {
  const queryClient = useQueryClient();
  const saving = useMutation({
    mutationKey: RUN_ENVIRONMENT_SAVE,
    mutationFn: (changed: Partial<RunEnvironmentOfficeLimitsChange>) => {
      const set = runEnvironmentSetFrom(queryClient, changed);
      return set ? changeRunEnvironmentOfficeLimits(set) : Promise.reject(new Error(NOT_READ_YET));
    },
    onSuccess: (saved) =>
      queryClient.setQueryData(runEnvironmentOfficeLimitsQuery().queryKey, saved),
  });
  const busy = useIsMutating({ mutationKey: RUN_ENVIRONMENT_SAVE }) > 0;
  return { saving, busy };
}

/** Saves one change of the test instances' settings, the rest as cached. */
export function useTestInstanceSettingsSave(): WholeSetSave<
  Partial<TestInstanceSettings>,
  TestInstanceSettings
> {
  const queryClient = useQueryClient();
  const saving = useMutation({
    mutationKey: TEST_INSTANCE_SAVE,
    mutationFn: (changed: Partial<TestInstanceSettings>) => {
      const set = testInstanceSetFrom(queryClient, changed);
      return set ? changeTestInstanceSettings(set) : Promise.reject(new Error(NOT_READ_YET));
    },
    onSuccess: (saved) => queryClient.setQueryData(testInstanceQueries.settings().queryKey, saved),
  });
  const busy = useIsMutating({ mutationKey: TEST_INSTANCE_SAVE }) > 0;
  return { saving, busy };
}
