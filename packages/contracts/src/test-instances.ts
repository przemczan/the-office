import { z } from "zod";
import { connectedDeviceKindSchema, relayTabSchema } from "./devices.js";
import { webEventSchema } from "./events.js";
import { officeAction } from "./office-actions.js";
import { entryPointSchema, testTargetKeySchema } from "./test-targets.js";
import { authorSchema } from "./work.js";

/** The kinds a Test instance may be (spec §2.12, "Kinds"). */
export const testInstanceKindSchema = z.enum(["hosted", "build-to-install", "install-on-a-device"]);
export type TestInstanceKind = z.infer<typeof testInstanceKindSchema>;

/**
 * A Test instance's state (spec §2.12, "Test instance states"): Hosted goes Building → Running →
 * Stopped, or Failed; Built is Build to install's; Install on a device goes Building → Installing →
 * Installed, or Failed.
 */
export const testInstanceStateSchema = z.enum([
  "building",
  "running",
  "built",
  "installing",
  "installed",
  "stopped",
  "failed",
]);
export type TestInstanceState = z.infer<typeof testInstanceStateSchema>;

/** The states that count toward Test instances at once; a Hosted instance holds its Proxy port. */
export const ACTIVE_TEST_INSTANCE_STATES: readonly TestInstanceState[] = [
  "building",
  "installing",
  "running",
];

/** The Project device an Install on a device instance installs on, as it was at launch. */
export const testInstanceDeviceSchema = z.object({
  projectDeviceId: z.uuid(),
  name: z.string(),
  kind: connectedDeviceKindSchema,
});
export type TestInstanceDevice = z.infer<typeof testInstanceDeviceSchema>;

/** One of a Built instance's files: its name and its size in bytes. */
export const testBuildFileSchema = z.object({ name: z.string(), size: z.number().int().min(0) });
export type TestBuildFile = z.infer<typeof testBuildFileSchema>;

/** One launch of one test target on one branch of one Project. */
export const testInstanceSchema = z.object({
  id: z.uuid(),
  /** The Initiative it is linked to, whose page shows it too; null when it is linked to none. */
  initiativeId: z.uuid().nullable(),
  projectId: z.string(),
  /** The branch it runs. */
  branch: z.string(),
  targetKey: z.string(),
  /** The target's name when it was launched, kept should the target be renamed or removed. */
  targetName: z.string(),
  kind: testInstanceKindSchema,
  state: testInstanceStateSchema,
  /** The branch tip it runs, fetched at launch; null until the checkout has it. */
  commit: z.string().nullable(),
  /** The Proxy port a Hosted instance was given; null once Stopped or Failed, and for Build to install. */
  port: z.number().int().nullable(),
  /** Why it failed, in the user's words; null unless Failed. */
  failedReason: z.string().nullable(),
  launchedBy: authorSchema,
  launchedAt: z.iso.datetime(),
  /** When it became Running; null before. */
  runningAt: z.iso.datetime().nullable(),
  /** When it became Stopped, Failed or Built; null while Building or Running. */
  endedAt: z.iso.datetime().nullable(),
  /** A Built instance's files by name, to download; empty for Hosted and until Built. */
  files: z.array(testBuildFileSchema),
  /** Whether a Built instance's files were removed, as newer builds or its Initiative's end do. */
  filesRemoved: z.boolean(),
  /** When it was removed from the lists; null while listed. Only a log link reaches a removed one. */
  removedAt: z.iso.datetime().nullable(),
  /** The Action whose run launched it, shown "Run as <Action>"; null when launched by hand. */
  runAs: z.object({ actionKey: z.string(), actionName: z.string() }).nullable(),
  /** An Install on a device instance's device, shown "on <device>"; null for every other kind. */
  device: testInstanceDeviceSchema.nullable(),
  /** An Install on a device instance's build, launched or reused, once it has one; null otherwise. */
  buildInstanceId: z.uuid().nullable(),
  /**
   * A Build to install instance an Install on a device instance launched, shown "Built for
   * <target>": that Install on a device target; null for every other.
   */
  builtFor: z.object({ targetKey: z.string(), targetName: z.string() }).nullable(),
});
export type TestInstance = z.infer<typeof testInstanceSchema>;

/**
 * What an Install on a device target installs, and on what: its Build to install target and its
 * Project device, each by its name as the Project has it now, or null when it is gone.
 */
export const installSettingsSchema = z.object({
  buildTargetKey: z.string(),
  buildTargetName: z.string().nullable(),
  projectDeviceId: z.string(),
  device: testInstanceDeviceSchema.nullable(),
});
export type InstallSettings = z.infer<typeof installSettingsSchema>;

/** A test target of a Project as the Initiative page's Test instances block shows it. */
export const initiativeTestTargetSchema = z.object({
  key: z.string(),
  name: z.string(),
  kind: testInstanceKindSchema,
  /** A Hosted or Build to install target's entry point; null for Install on a device. */
  entryPoint: entryPointSchema.nullable(),
  /** An Install on a device target's settings; null for every other kind. */
  installs: installSettingsSchema.nullable(),
  /** Its instances on this Initiative, newest first. */
  instances: z.array(testInstanceSchema),
});
export type InitiativeTestTarget = z.infer<typeof initiativeTestTargetSchema>;

/** One Project where the Initiative has a branch, with its test targets. */
export const initiativeTestInstancesProjectSchema = z.object({
  projectId: z.string(),
  /** Whether the Project's Run environment is On, which a Hosted launch needs. */
  runEnvironmentOn: z.boolean(),
  /** The Initiative branch's last commit known here; null when it has none yet. */
  branchCommit: z.string().nullable(),
  targets: z.array(initiativeTestTargetSchema),
});
export type InitiativeTestInstancesProject = z.infer<typeof initiativeTestInstancesProjectSchema>;

/** GET /initiatives/:id/test-instances: a group per Project where the Initiative has a branch. */
export const initiativeTestInstancesSchema = z.object({
  projects: z.array(initiativeTestInstancesProjectSchema),
});
export type InitiativeTestInstances = z.infer<typeof initiativeTestInstancesSchema>;

/**
 * A branch to launch on, as git takes a branch's name: no space, control character or any of
 * `~^:?*[\`, no `..`, `@{` or `//`, not starting with `-` or `/`, not ending with `/`, `.` or `.lock`.
 */
export const testInstanceBranchSchema = z
  .string()
  .min(1)
  .max(250)
  .refine(
    (branch) =>
      ![...branch].some((character) => character.charCodeAt(0) < 0x20 || character === "\u007f") &&
      !/[\s~^:?*[\\]/.test(branch) &&
      !/\.\.|@\{|\/\//.test(branch) &&
      !/^[-/]/.test(branch) &&
      !/(\/|\.|\.lock)$/.test(branch) &&
      !branch.split("/").some((part) => part.startsWith(".")),
    { error: "That isn't a branch's name." },
  );

/** A Hosted, Build to install or Install on a device test target of a Project, to launch. */
export const launchableTestTargetSchema = z.object({
  key: z.string(),
  name: z.string(),
  kind: testInstanceKindSchema,
  /** A Hosted or Build to install target's entry point; null for Install on a device. */
  entryPoint: entryPointSchema.nullable(),
  /** An Install on a device target's settings; null for every other kind. */
  installs: installSettingsSchema.nullable(),
});
export type LaunchableTestTarget = z.infer<typeof launchableTestTargetSchema>;

/** One branch of a Project with the instances launched on it. */
export const projectTestBranchSchema = z.object({
  name: z.string(),
  /** The branch's last commit known here; null when it has none here. */
  branchCommit: z.string().nullable(),
  /** Newest first. */
  instances: z.array(testInstanceSchema),
});
export type ProjectTestBranch = z.infer<typeof projectTestBranchSchema>;

/**
 * GET /projects/:id/test-instances: the Project's test targets to launch and every instance
 * launched on it, linked to an Initiative or not, by branch, the one launched on last first.
 */
export const projectTestInstancesSchema = z.object({
  /** Whether the Project's Run environment is On, which a Hosted launch needs. */
  runEnvironmentOn: z.boolean(),
  targets: z.array(launchableTestTargetSchema),
  branches: z.array(projectTestBranchSchema),
  /** The Initiatives its instances are linked to, with their names. */
  initiatives: z.array(z.object({ id: z.uuid(), name: z.string() })),
});
export type ProjectTestInstances = z.infer<typeof projectTestInstancesSchema>;

/**
 * POST /projects/:id/test-instances: launch a test target on a branch; it answers the new
 * instance, linked to the active Initiative whose branch it is, if any.
 */
export const projectTestInstanceLaunchSchema = z.object({
  branch: testInstanceBranchSchema,
  targetKey: testTargetKeySchema,
  /** The tab relaying an Install on a device target's device over USB (spec §2.13). */
  relayTab: relayTabSchema.optional(),
});
export type ProjectTestInstanceLaunch = z.infer<typeof projectTestInstanceLaunchSchema>;

/** POST /initiatives/:id/test-instances: launch a test target; it answers the new instance. */
export const testInstanceLaunchSchema = z.object({
  projectId: z.string(),
  targetKey: testTargetKeySchema,
  /** The tab relaying an Install on a device target's device over USB (spec §2.13). */
  relayTab: relayTabSchema.optional(),
});
export type TestInstanceLaunch = z.infer<typeof testInstanceLaunchSchema>;

/**
 * GET /test-instances/addresses: the hostnames a Running Hosted instance's Proxy port is reached
 * at, the one the page was opened at first, then those the proxy listens on (spec §2.12).
 */
export const testInstanceAddressesSchema = z.object({ hostnames: z.array(z.string()).min(1) });
export type TestInstanceAddresses = z.infer<typeof testInstanceAddressesSchema>;

/**
 * POST /test-instances/:id/open: which of the addresses to open the instance at, by its hostname;
 * left out, the one the page was opened at.
 */
export const testInstanceOpenSchema = z.object({ hostname: z.string().min(1).optional() });
export type TestInstanceOpen = z.infer<typeof testInstanceOpenSchema>;

/** POST /test-instances/:id/open: the single-use hand-off link to the instance's own address. */
export const testInstanceOpeningSchema = z.object({ url: z.string() });
export type TestInstanceOpening = z.infer<typeof testInstanceOpeningSchema>;

/**
 * POST /test-instances/:id/files/:name/link: a link a phone opens without sign-in, for that one
 * file, until `expiresAt`; or, when the page was opened at localhost, which a phone can't reach,
 * `needs-lan-address`.
 */
export const testBuildFileLinkSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("link"), url: z.string(), expiresAt: z.iso.datetime() }),
  z.object({ kind: z.literal("needs-lan-address") }),
]);
export type TestBuildFileLink = z.infer<typeof testBuildFileLinkSchema>;

/**
 * GET /test-instances/:id/log?from=<offset>: the masked log from a byte offset, the offset to read
 * on from, and the instance's state, so a reader stops following once it has ended.
 */
export const testInstanceLogSchema = z.object({
  text: z.string(),
  nextOffset: z.number().int().min(0),
  state: testInstanceStateSchema,
});
export type TestInstanceLog = z.infer<typeof testInstanceLogSchema>;

/** The bounds of a Test instances limit, which the card offers and the service keeps. */
export interface TestInstanceLimitBounds {
  readonly min: number;
  readonly max: number;
}

/** Settings › Office limits: how many test instances may be Building, Installing or Running together. */
export const TEST_INSTANCES_AT_ONCE: TestInstanceLimitBounds = { min: 1, max: 6 };
/** Settings › Office limits: minutes a Running Hosted instance may go with no request. */
export const IDLE_TIME_MINUTES: TestInstanceLimitBounds = { min: 5, max: 240 };
/** Settings › Office limits: the ports a Proxy port range may use. */
export const PROXY_PORTS: TestInstanceLimitBounds = { min: 1024, max: 65_535 };
/** The most ports a Proxy port range may hold. */
export const MOST_PROXY_PORTS = 100;

function wholeNumberWithin(bounds: TestInstanceLimitBounds, error: string) {
  return z.int({ error }).min(bounds.min, { error }).max(bounds.max, { error });
}

const PROXY_PORT_ERROR = `A Proxy port is a whole number from ${PROXY_PORTS.min} to ${PROXY_PORTS.max}.`;

/**
 * GET and PUT /settings/test-instances: the three Test instances limits (spec §2.12, Defaults), the
 * whole set at once. The service also refuses a range that holds The Office's own port.
 */
export const testInstanceSettingsSchema = z
  .object({
    testInstancesAtOnce: wholeNumberWithin(
      TEST_INSTANCES_AT_ONCE,
      `Test instances at once is a whole number from ${TEST_INSTANCES_AT_ONCE.min} to ` +
        `${TEST_INSTANCES_AT_ONCE.max}.`,
    ),
    idleMinutes: wholeNumberWithin(
      IDLE_TIME_MINUTES,
      `Idle time is a whole number of minutes from ${IDLE_TIME_MINUTES.min} to ` +
        `${IDLE_TIME_MINUTES.max}.`,
    ),
    firstProxyPort: wholeNumberWithin(PROXY_PORTS, PROXY_PORT_ERROR),
    lastProxyPort: wholeNumberWithin(PROXY_PORTS, PROXY_PORT_ERROR),
  })
  .refine((settings) => settings.lastProxyPort >= settings.firstProxyPort, {
    path: ["lastProxyPort"],
    error: "The last Proxy port can't be below the first.",
  })
  .refine((settings) => settings.lastProxyPort - settings.firstProxyPort + 1 <= MOST_PROXY_PORTS, {
    path: ["lastProxyPort"],
    error: `Proxy ports hold at most ${MOST_PROXY_PORTS} ports.`,
  });
export type TestInstanceSettings = z.infer<typeof testInstanceSettingsSchema>;

/** The spec's defaults, until Settings saves others. */
export const DEFAULT_TEST_INSTANCE_SETTINGS: TestInstanceSettings = {
  testInstancesAtOnce: 2,
  idleMinutes: 30,
  firstProxyPort: 4400,
  lastProxyPort: 4419,
};

/**
 * A Test instance changed (launched, its state, stopped), so the Project page's card and its
 * Initiative's block, when it is linked to one, read it again; or the Test instances limits
 * changed, so Settings › Office limits reads them again.
 */
export const testInstanceWebEventSchema = z.discriminatedUnion("type", [
  webEventSchema.extend({
    type: z.literal("test-instance.changed"),
    instanceId: z.uuid(),
    projectId: z.string(),
    initiativeId: z.uuid().nullable(),
  }),
  webEventSchema.extend({ type: z.literal("test-instance-settings.changed") }),
]);
export type TestInstanceWebEvent = z.infer<typeof testInstanceWebEventSchema>;

const instanceIdField = z
  .uuid()
  .describe("The id of the Test instance, as the Project page lists it.");

/** Office action: launch a test target on an Initiative's branch. */
export const LAUNCH_INITIATIVE_TEST_INSTANCE_ACTION = officeAction({
  name: "launch_initiative_test_instance",
  title: "Launch a test instance on an Initiative",
  description:
    "Launches a test target of a Project on the branch of an active Initiative, linked to it, and answers the instance Building. Refused unless the Initiative is active with a branch in the Project, the target has its Secret variables typed, the limit has room and, for Hosted, the Project's Run environment is On; an Install on a device target is refused while its device is in use or over USB, which the user relays from the Task page.",
  input: z.object({
    initiativeId: z.uuid().describe("The id of the Initiative whose branch the instance runs."),
    ...testInstanceLaunchSchema.shape,
  }),
  answer: testInstanceSchema,
  route: { method: "POST", path: "/initiatives/:initiativeId/test-instances" },
  status: 201,
  area: "testInstancesAndDevices",
  group: "testInstances",
  offLimitsToTools: false,
  subject: ({ initiativeId }) => ({ kind: "initiative", id: initiativeId }),
});

/** Office action: launch a test target on any branch of a Project. */
export const LAUNCH_PROJECT_TEST_INSTANCE_ACTION = officeAction({
  name: "launch_project_test_instance",
  title: "Launch a test instance on a branch",
  description:
    "Launches a test target of a Project on one of its branches, linked to the active Initiative whose branch it is, if any, and answers the instance Building. Refused as launching on an Initiative is, an Install on a device target included.",
  input: z.object({
    projectId: z.string().describe("The id of the Project."),
    ...projectTestInstanceLaunchSchema.shape,
  }),
  answer: testInstanceSchema,
  route: { method: "POST", path: "/projects/:projectId/test-instances" },
  status: 201,
  area: "testInstancesAndDevices",
  group: "testInstances",
  offLimitsToTools: false,
  subject: ({ projectId }) => ({ kind: "project", id: projectId }),
});

/** Office action: stop a Running Hosted test instance. */
export const STOP_TEST_INSTANCE_ACTION = officeAction({
  name: "stop_test_instance",
  title: "Stop a test instance",
  description:
    "Stops a Building or Running test instance, or an Installing one, and frees its Proxy port. An instance that has ended stays as it is.",
  input: z.object({ instanceId: instanceIdField }),
  answer: testInstanceSchema,
  route: { method: "POST", path: "/test-instances/:instanceId/stop" },
  area: "testInstancesAndDevices",
  group: "testInstances",
  offLimitsToTools: false,
  subject: ({ instanceId }) => ({ kind: "test-instance", id: instanceId }),
});

/** How many test instances removing the Stopped and Failed ones of a Project took out of the lists. */
export const removedTestInstancesSchema = z.object({ removed: z.number().int().nonnegative() });

/** Office action: remove one Stopped or Failed test instance from the lists. */
export const REMOVE_TEST_INSTANCE_ACTION = officeAction({
  name: "remove_test_instance",
  title: "Remove a test instance",
  description:
    "Removes a Stopped or Failed test instance from the lists of the Project page and the Initiative page. Its row and log stay, for the Action run that launched it. Refused for an instance in any other state.",
  input: z.object({ instanceId: instanceIdField }),
  answer: testInstanceSchema,
  route: { method: "POST", path: "/test-instances/:instanceId/remove" },
  area: "testInstancesAndDevices",
  group: "testInstances",
  offLimitsToTools: false,
  subject: ({ instanceId }) => ({ kind: "test-instance", id: instanceId }),
});

/** Office action: remove every Stopped or Failed test instance of a Project from the lists. */
export const REMOVE_ENDED_TEST_INSTANCES_ACTION = officeAction({
  name: "remove_ended_test_instances",
  title: "Remove the Stopped test instances of a Project",
  description:
    "Removes every Stopped or Failed test instance of the Project, on all its branches, from the lists, and answers how many it removed. Their logs stay. Built and Installed instances stay listed.",
  input: z.object({ projectId: z.string().describe("The id of the Project.") }),
  answer: removedTestInstancesSchema,
  route: { method: "POST", path: "/projects/:projectId/test-instances/remove-ended" },
  area: "testInstancesAndDevices",
  group: "testInstances",
  offLimitsToTools: false,
  subject: ({ projectId }) => ({ kind: "project", id: projectId }),
});

/** Office action: open a Running Hosted test instance at an address. */
export const OPEN_TEST_INSTANCE_ACTION = officeAction({
  name: "open_test_instance",
  title: "Open a test instance",
  description:
    "Makes a single-use link, good for about 60 seconds, that signs the person who opens it in to a Running Hosted test instance. Give a hostname to open it at one of the addresses The Office is reached at; left out, the first one. Refused unless the instance is Running. Never write the link into a log or a file: pass it on once, to the user.",
  input: z.object({
    instanceId: instanceIdField,
    ...testInstanceOpenSchema.shape,
  }),
  answer: testInstanceOpeningSchema,
  route: { method: "POST", path: "/test-instances/:instanceId/open" },
  area: "testInstancesAndDevices",
  group: "testInstances",
  offLimitsToTools: false,
  subject: ({ instanceId }) => ({ kind: "test-instance", id: instanceId }),
});

/** Office action: a link a phone opens to download one built file. */
export const LINK_BUILT_FILE_ACTION = officeAction({
  name: "link_built_file",
  title: "Get a built file's link",
  description:
    "Makes a link, good for an hour, that downloads one file of a Built test instance without signing in, such as for a phone's QR code. Answers The Office's public address, or else its first address on the local network; when it has neither, the user must open The Office by its LAN address first.",
  input: z.object({
    instanceId: instanceIdField,
    name: z.string().min(1).describe("The file's name, as the instance lists its files."),
  }),
  answer: testBuildFileLinkSchema,
  route: { method: "POST", path: "/test-instances/:instanceId/files/:name/link" },
  area: "testInstancesAndDevices",
  group: "testInstances",
  offLimitsToTools: false,
  subject: ({ instanceId }) => ({ kind: "test-instance", id: instanceId }),
});

/** Office action: the Test instances limits of Settings › Office limits. */
export const SET_TEST_INSTANCE_SETTINGS_ACTION = officeAction({
  name: "set_test_instance_settings",
  title: "Change the Test instances limits",
  description:
    "Sets the three Test instances limits, the whole set at once: how many run at once, the idle minutes before one stops, and the first and last Proxy port (a range that holds The Office's own port is refused). Answers the limits saved.",
  input: testInstanceSettingsSchema,
  answer: testInstanceSettingsSchema,
  route: { method: "PUT", path: "/settings/test-instances" },
  area: "officeSettings",
  group: "officeSettings",
  offLimitsToTools: true,
  subject: () => ({ kind: "office-setting", id: "test-instances" }),
});

/** Test instances' Office actions, each declared above. */
export const TEST_INSTANCE_OFFICE_ACTIONS = [
  LAUNCH_INITIATIVE_TEST_INSTANCE_ACTION,
  LAUNCH_PROJECT_TEST_INSTANCE_ACTION,
  STOP_TEST_INSTANCE_ACTION,
  REMOVE_TEST_INSTANCE_ACTION,
  REMOVE_ENDED_TEST_INSTANCES_ACTION,
  OPEN_TEST_INSTANCE_ACTION,
  LINK_BUILT_FILE_ACTION,
  SET_TEST_INSTANCE_SETTINGS_ACTION,
] as const;
