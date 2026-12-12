import { queryOptions } from "@tanstack/react-query";
import {
  API_PATH,
  healthReportSchema,
  inUseSchema,
  testBuildFileLinkSchema,
  initiativeTestInstancesSchema,
  projectTestInstancesSchema,
  removedTestInstancesSchema,
  testInstanceAddressesSchema,
  testInstanceLogSchema,
  testInstanceOpeningSchema,
  testInstanceSchema,
  testInstanceSettingsSchema,
  testInstanceWebEventSchema,
  type ProjectTestInstanceLaunch,
  type TestBuildFileLink,
  type TestInstance,
  type TestInstanceLaunch,
  type TestInstanceLog,
  type TestInstanceOpening,
  type TestInstanceSettings,
  type TestInstanceWebEvent,
} from "@the-office/contracts";
import { getFromApi, sendToApi } from "./api-client.ts";
import type { EventInvalidations } from "./event-stream-provider.tsx";

const TEST_INSTANCES = ["test-instances"] as const;
const SETTINGS = ["settings", "test-instances"] as const;
const HEALTH = ["health"] as const;

export const testInstanceQueries = {
  /**
   * The Initiative page's Test instances block: a group per Project on the Initiative's branch,
   * its test targets and their instances, newest first.
   */
  ofInitiative: (initiativeId: string) =>
    queryOptions({
      queryKey: [...TEST_INSTANCES, "initiative", initiativeId],
      queryFn: ({ signal }) =>
        getFromApi(
          `/initiatives/${initiativeId}/test-instances`,
          initiativeTestInstancesSchema,
          signal,
        ),
    }),
  /**
   * A Project's Test instances card: its Hosted and Build to install test targets and every
   * instance launched on it, by branch, the branch launched on last first.
   */
  ofProject: (projectId: string) =>
    queryOptions({
      queryKey: [...TEST_INSTANCES, "project", projectId],
      queryFn: ({ signal }) =>
        getFromApi(`/projects/${projectId}/test-instances`, projectTestInstancesSchema, signal),
    }),
  /**
   * The hostnames a Running Hosted instance's Proxy port is reached at, this page's own first;
   * read once a Running instance is shown, and again after a minute, as a network comes and goes.
   */
  addresses: () =>
    queryOptions({
      queryKey: [...TEST_INSTANCES, "addresses"],
      queryFn: ({ signal }) =>
        getFromApi("/test-instances/addresses", testInstanceAddressesSchema, signal),
      staleTime: 60_000,
    }),
  /** Settings › Office limits: how many test instances count against Test instances at once. */
  inUse: () =>
    queryOptions({
      queryKey: [...TEST_INSTANCES, "in-use"],
      queryFn: ({ signal }) => getFromApi("/test-instances/in-use", inUseSchema, signal),
    }),
  /** Settings › Office limits: Test instances at once, Idle time and Proxy ports. */
  settings: () =>
    queryOptions({
      queryKey: SETTINGS,
      queryFn: ({ signal }) =>
        getFromApi("/settings/test-instances", testInstanceSettingsSchema, signal),
    }),
  /**
   * Whether this service is a test instance of The Office, read once: it needs no sign-in, so the
   * sign-in page shows the banner too.
   */
  health: () =>
    queryOptions({
      queryKey: HEALTH,
      queryFn: ({ signal }) => getFromApi("/health", healthReportSchema, signal),
      staleTime: Infinity,
    }),
};

/** Launches a test target on the Initiative's branch; it answers the new instance, Building. */
export function launchTestInstance(
  initiativeId: string,
  launch: TestInstanceLaunch,
): Promise<TestInstance> {
  return sendToApi(
    "POST",
    `/initiatives/${initiativeId}/test-instances`,
    launch,
    testInstanceSchema,
  );
}

/**
 * Launches a test target on a branch of the Project; it answers the new instance, Building, linked
 * to the active Initiative whose branch it is, if any.
 */
export function launchOnBranch(
  projectId: string,
  launch: ProjectTestInstanceLaunch,
): Promise<TestInstance> {
  return sendToApi("POST", `/projects/${projectId}/test-instances`, launch, testInstanceSchema);
}

export function stopTestInstance(instanceId: string): Promise<TestInstance> {
  return sendToApi("POST", `/test-instances/${instanceId}/stop`, {}, testInstanceSchema);
}

/** Takes a Stopped or Failed instance out of the lists; its log stays. */
export function removeTestInstance(instanceId: string): Promise<TestInstance> {
  return sendToApi("POST", `/test-instances/${instanceId}/remove`, {}, testInstanceSchema);
}

/** Takes every Stopped or Failed instance of the Project out of the lists; answers how many. */
export async function removeEndedTestInstances(projectId: string): Promise<number> {
  const { removed } = await sendToApi(
    "POST",
    `/projects/${projectId}/test-instances/remove-ended`,
    {},
    removedTestInstancesSchema,
  );
  return removed;
}

/**
 * The single-use hand-off link to a Running instance at one of its addresses, by its hostname;
 * this page's own when none is given.
 */
export function openTestInstance(
  instanceId: string,
  hostname?: string,
): Promise<TestInstanceOpening> {
  return sendToApi(
    "POST",
    `/test-instances/${instanceId}/open`,
    hostname === undefined ? {} : { hostname },
    testInstanceOpeningSchema,
  );
}

/** Where a Built instance's file downloads from, behind sign-in: a Download link's href. */
export function testBuildFileAddress(instanceId: string, name: string): string {
  return `${API_PATH}/test-instances/${instanceId}/files/${encodeURIComponent(name)}`;
}

/**
 * A link a phone opens without sign-in, for this one file and an hour, at the address the page was
 * opened at; or, opened at localhost, that it needs The Office's LAN address instead.
 */
export function linkTestBuildFile(instanceId: string, name: string): Promise<TestBuildFileLink> {
  return sendToApi(
    "POST",
    `/test-instances/${instanceId}/files/${encodeURIComponent(name)}/link`,
    {},
    testBuildFileLinkSchema,
  );
}

/** The masked log from byte `from` on, with the offset to read on from and the instance's state. */
export function readTestInstanceLog(
  instanceId: string,
  from: number,
  signal?: AbortSignal,
): Promise<TestInstanceLog> {
  return getFromApi(
    `/test-instances/${instanceId}/log?from=${from}`,
    testInstanceLogSchema,
    signal,
  );
}

export function changeTestInstanceSettings(
  settings: TestInstanceSettings,
): Promise<TestInstanceSettings> {
  return sendToApi("PUT", "/settings/test-instances", settings, testInstanceSettingsSchema);
}

/** The event type the Log window also hears, to read on at once. */
export const TEST_INSTANCE_CHANGED = "test-instance.changed";

export const testInstanceEventInvalidations: Readonly<
  Record<TestInstanceWebEvent["type"], EventInvalidations[string]>
> = {
  [TEST_INSTANCE_CHANGED]: (event) => {
    const read = testInstanceWebEventSchema.safeParse(event);
    if (!read.success || read.data.type !== "test-instance.changed") return [TEST_INSTANCES];
    const parsed = read.data;
    return [
      testInstanceQueries.inUse().queryKey,
      testInstanceQueries.ofProject(parsed.projectId).queryKey,
      ...(parsed.initiativeId === null
        ? []
        : [testInstanceQueries.ofInitiative(parsed.initiativeId).queryKey]),
    ];
  },
  "test-instance-settings.changed": () => [SETTINGS],
};
