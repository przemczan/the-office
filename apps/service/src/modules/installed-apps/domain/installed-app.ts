import type { HostKey } from "../../office-identity/index.domain.js";
import {
  allowsAnyCommand,
  FULL_ACCESS_STATE_LABELS,
  fullAccessStateOf,
  type FullAccess,
} from "./full-access.js";
import type { SetupAnswer } from "./guard-answers.js";
import { InstalledAppRefused } from "./installed-app-refused.js";
import {
  commandWords,
  fingerprintOf,
  OPERATION_LABELS,
  OPERATIONS,
  RUN_KINDS,
  RUN_LABELS,
  sameCommand,
  type Commands,
  type Operation,
  type OperationCommand,
  type RunKind,
} from "./operations.js";
import { hideTexts, type TextToHide } from "./output-masking.js";
import { AGENT_PERMISSION_LABELS, permissionFor, type Permissions } from "./permissions.js";
import type { RecordAuthor, RecordEntry, SettingEntry } from "./record.js";
import type { RunningChange } from "./running-change.js";
import { serverState, type Server, type UserMention } from "./server.js";
import { SETUP_VERSION } from "./server-setup.js";
import { FIRST_STATUS_FIELDS, type StatusFields, type StatusReading } from "./status-reading.js";

/** Production, the default, or Test. */
export type InstalledAppMark = "production" | "test";

export const MARK_LABELS: Readonly<Record<InstalledAppMark, string>> = {
  production: "Production",
  test: "Test",
};

/** The public half of an Installed app's key; the private one is a file alone (spec §2.18, "Keys"). */
export interface AppKey {
  readonly publicKey: HostKey;
  readonly madeAt: Date;
  readonly madeBy: UserMention;
}

/** What the Server last said of the setup there. */
export interface SetupCheck {
  readonly answer: SetupAnswer;
  readonly checkedAt: Date;
}

export interface Notes {
  readonly text: string;
  readonly changedAt: Date | null;
  readonly changedBy: UserMention | null;
}

/** One Project's app on one Server (spec §2.18, "Installed app"). */
export interface InstalledApp {
  readonly id: string;
  readonly projectId: string;
  readonly serverId: string;
  readonly name: string;
  readonly mark: InstalledAppMark;
  readonly commands: Commands;
  readonly statusFields: StatusFields;
  readonly notes: Notes;
  /** What Agents may do on it; the user alone changes them. */
  readonly permissions: Permissions;
  /** Null while it is off in The Office, as it is exactly while Any command is Off. */
  readonly fullAccess: FullAccess | null;
  /** Whether it was ever turned on, so its account may still be on the Server. */
  readonly hadFullAccess: boolean;
  readonly textsToHide: readonly TextToHide[];
  /** Its restricted account on the Server. */
  readonly account: string;
  readonly key: AppKey;
  /** Null before the first, and once a new key has yet to reach the Server. */
  readonly setupCheck: SetupCheck | null;
  /** The last status that ran. */
  readonly status: (StatusReading & { readonly readAt: Date }) | null;
  /** Why the newest status didn't run or finish; null once one did. */
  readonly statusFailure: { readonly at: Date; readonly reason: string } | null;
  /** The change running now, one at a time; null for none. */
  readonly runningChange: RunningChange | null;
  readonly addedAt: Date;
  readonly addedBy: UserMention;
}

/** What stays of an Installed app that was removed, beside its record. */
export interface RemovedInstalledApp {
  readonly id: string;
  readonly projectId: string;
  readonly name: string;
  readonly serverName: string;
  readonly account: string;
  readonly hadFullAccess: boolean;
  readonly removedAt: Date;
  readonly removedBy: UserMention;
}

/** What the page says of the setup on the Server (spec §2.18, "The setup check"). */
export interface SetupState {
  readonly state: "not-set-up" | "set-up" | "out-of-date" | "not-known";
  /** The operations whose command the Server doesn't have as it is now. */
  readonly outOfDate: readonly Operation[];
  readonly earlierVersion: boolean;
}

/** An Installed app after a change, with what the change adds to its record. */
export interface InstalledAppChange {
  readonly app: InstalledApp;
  readonly entries: readonly RecordEntry[];
  /** Masks the outputs kept from before again. */
  readonly maskKept?: (output: string) => string;
}

/** Who makes a change and when; `newId` names its entries. */
export interface ChangeMade {
  readonly user: UserMention;
  readonly at: Date;
  readonly newId: () => string;
}

/** Commands by operation, null turning one off; an operation left out stays as it is. */
export type CommandChanges = Readonly<Partial<Record<Operation, OperationCommand | null>>>;

export interface NewInstalledApp {
  readonly id: string;
  readonly projectId: string;
  readonly name: string;
  readonly mark: InstalledAppMark;
  readonly account: string;
  readonly publicKey: HostKey;
}

export function addInstalledApp(
  { publicKey, ...given }: NewInstalledApp,
  server: Server,
  made: ChangeMade,
): InstalledAppChange {
  const app: InstalledApp = {
    ...given,
    serverId: server.id,
    commands: {},
    statusFields: FIRST_STATUS_FIELDS,
    notes: { text: "", changedAt: null, changedBy: null },
    permissions: {},
    fullAccess: null,
    hadFullAccess: false,
    textsToHide: [],
    key: { publicKey, madeAt: made.at, madeBy: made.user },
    setupCheck: null,
    status: null,
    statusFailure: null,
    runningChange: null,
    addedAt: made.at,
    addedBy: made.user,
  };
  return withSettings(app, [["Installed app", null, placeWords(app, server.name)]], made);
}

export function renameOrMark(
  app: InstalledApp,
  { name, mark }: Pick<InstalledApp, "name" | "mark">,
  made: ChangeMade,
): InstalledAppChange {
  return withSettings(
    { ...app, name, mark },
    [
      ["Name", app.name, name],
      ["Production or Test", MARK_LABELS[app.mark], MARK_LABELS[mark]],
    ],
    made,
  );
}

/**
 * Sets, changes or clears commands, all of them at once. `lastStatus` is the last status that ran:
 * other Status fields read it again, so a wrong one is seen at once.
 */
export function changeCommands(
  app: InstalledApp,
  changes: CommandChanges,
  statusFields: StatusFields | undefined,
  readAgain: ((fields: StatusFields) => StatusReading) | undefined,
  made: ChangeMade,
  proposedBy: string | null = null,
): InstalledAppChange {
  const commands: Partial<Record<Operation, OperationCommand>> = { ...app.commands };
  for (const operation of OPERATIONS) {
    const command = changes[operation];
    if (command === null) delete commands[operation];
    else if (command !== undefined) commands[operation] = command;
  }
  const fields = statusFields ?? app.statusFields;
  const fieldsChange = settingsOfFields(app.statusFields, fields).length > 0;
  const reading = app.status && readAgain && fieldsChange ? readAgain(fields) : null;
  return withSettings(
    {
      ...app,
      commands,
      statusFields: fields,
      status: app.status && reading ? { ...app.status, ...reading } : app.status,
    },
    commandSettings(app, changes, statusFields),
    made,
    proposedBy,
  );
}

/** What `changeCommands` would change, as the record says it: only what differs. */
export function commandSettings(
  app: InstalledApp,
  changes: CommandChanges,
  statusFields: StatusFields | undefined,
): readonly Setting[] {
  const commands = OPERATIONS.flatMap((operation): Setting[] => {
    const command = changes[operation];
    const before = app.commands[operation];
    if (command === undefined || sameCommand(before, command ?? undefined)) return [];
    return [[commandSettingLabel(operation), wordsOf(before), wordsOf(command ?? undefined)]];
  });
  return [...commands, ...(statusFields ? settingsOfFields(app.statusFields, statusFields) : [])];
}

/** What an operation's command is called in the record. */
export function commandSettingLabel(operation: Operation): string {
  return `${OPERATION_LABELS[operation]} · Command`;
}

export function changeNotes(
  app: InstalledApp,
  text: string,
  made: ChangeMade,
  proposedBy: string | null = null,
): InstalledAppChange {
  if (text === app.notes.text) return { app, entries: [] };
  return withSettings(
    { ...app, notes: { text, changedAt: made.at, changedBy: made.user } },
    [["Notes", app.notes.text || null, text || null]],
    made,
    proposedBy,
  );
}

/**
 * What Agents may do from now on, with an entry for each setting that changes. Any command leaving
 * Off turns Full access on in The Office, by the key made for it; going back to Off turns it off.
 */
export function changePermissions(
  app: InstalledApp,
  permissions: Permissions,
  made: ChangeMade,
  fullAccessKey?: HostKey,
): InstalledAppChange {
  const fullAccess = allowsAnyCommand(permissions)
    ? (app.fullAccess ?? newFullAccess(fullAccessKey, made))
    : null;
  const changed: InstalledApp = {
    ...app,
    permissions,
    fullAccess,
    hadFullAccess: app.hadFullAccess || fullAccess !== null,
  };
  return withSettings(
    changed,
    [
      ...RUN_KINDS.map((kind): Setting => [
        `${RUN_LABELS[kind]} · Agents`,
        permissionWords(app.permissions, kind),
        permissionWords(permissions, kind),
      ]),
      fullAccessSetting(app, changed),
    ],
    made,
  );
}

/** What a user's check of the Server's side changes of Full access, as the record says it. */
export function fullAccessChecked(
  before: InstalledApp,
  app: InstalledApp,
  made: ChangeMade,
): InstalledAppChange {
  return withSettings(app, [fullAccessSetting(before, app)], made);
}

function newFullAccess(publicKey: HostKey | undefined, { at, user }: ChangeMade): FullAccess {
  if (publicKey === undefined) {
    throw new InstalledAppRefused(["Full access was turned off meanwhile. Turn it on again."]);
  }
  return { key: { publicKey, madeAt: at, madeBy: user }, check: null };
}

function fullAccessSetting(before: InstalledApp, after: InstalledApp): Setting {
  const [from, to] = [before, after].map(
    (app) => FULL_ACCESS_STATE_LABELS[fullAccessStateOf(app)],
  ) as [string, string];
  return ["Full access", from, to];
}

export function addTextToHide(
  app: InstalledApp,
  text: TextToHide,
  made: ChangeMade,
): InstalledAppChange {
  return {
    ...withSettings(
      { ...app, textsToHide: [...app.textsToHide, text] },
      [["Text to hide", null, text.name]],
      made,
    ),
    maskKept: (output) => hideTexts(output, [text]),
  };
}

export function removeTextToHide(
  app: InstalledApp,
  textId: string,
  made: ChangeMade,
): InstalledAppChange {
  const removed = app.textsToHide.find(({ id }) => id === textId);
  if (removed === undefined) return { app, entries: [] };
  return withSettings(
    { ...app, textsToHide: app.textsToHide.filter(({ id }) => id !== textId) },
    [["Text to hide", removed.name, null]],
    made,
  );
}

/** The key's old half is gone, so the Server lets The Office in only once it is set up again. */
export function replaceKey(
  app: InstalledApp,
  publicKey: HostKey,
  made: ChangeMade,
): InstalledAppChange {
  return withSettings(
    { ...app, key: { publicKey, madeAt: made.at, madeBy: made.user }, setupCheck: null },
    [["Key", app.key.publicKey.fingerprint, publicKey.fingerprint]],
    made,
  );
}

/** The entry that ends the record of an app removed from its Project. */
export function removalEntries(
  app: InstalledApp,
  serverName: string,
  made: ChangeMade,
): readonly RecordEntry[] {
  return withSettings(app, [["Installed app", placeWords(app, serverName), null]], made).entries;
}

/** Keeps what the Server said of its setup, unless a new key has come since it was asked. */
export function withSetupCheck(
  app: InstalledApp,
  check: SetupCheck,
  askedWith: HostKey,
): InstalledApp {
  return app.key.publicKey.key === askedWith.key ? { ...app, setupCheck: check } : app;
}

export function setupStateOf(app: InstalledApp, server: Server): SetupState {
  const answer = app.setupCheck?.answer;
  if (answer?.kind !== "checked") return notCompared("not-set-up");
  if (serverState(server) !== "reachable") return notCompared("not-known");
  const outOfDate = OPERATIONS.filter((operation) => !isOnServer(app, operation, answer));
  const earlierVersion = answer.version < SETUP_VERSION;
  return {
    state: outOfDate.length > 0 || earlierVersion ? "out-of-date" : "set-up",
    outOfDate,
    earlierVersion,
  };
}

/** Whether the Server holds the operation's command as it is now, or none when it is off. */
export function isOnServer(
  { commands }: InstalledApp,
  operation: Operation,
  { fingerprints }: Extract<SetupAnswer, { kind: "checked" }>,
): boolean {
  const command = commands[operation];
  return fingerprints[operation] === (command && fingerprintOf(command));
}

function notCompared(state: "not-set-up" | "not-known"): SetupState {
  return { state, outOfDate: [], earlierVersion: false };
}

/** What a setting is called on the page, and its values before and after. */
export type Setting = readonly [what: string, from: string | null, to: string | null];

function settingsOfFields(before: StatusFields, after: StatusFields): Setting[] {
  const settings: Setting[] = [
    ["Status · Version follows", before.versionFollows || null, after.versionFollows || null],
    [
      "Status · Healthy when it shows",
      listWords(before.healthyTexts),
      listWords(after.healthyTexts),
    ],
    [
      "Status · Unhealthy when it shows",
      listWords(before.unhealthyTexts),
      listWords(after.unhealthyTexts),
    ],
  ];
  return settings.filter(isChanged);
}

function withSettings(
  app: InstalledApp,
  settings: readonly Setting[],
  { user, at, newId }: ChangeMade,
  proposedBy: string | null = null,
): InstalledAppChange {
  const by: RecordAuthor = { kind: "user", ...user };
  const entries = settings.filter(isChanged).map(([what, from, to]): SettingEntry => ({
    kind: "setting",
    id: newId(),
    installedAppId: app.id,
    at,
    by,
    what,
    from,
    to,
    proposedBy,
  }));
  return { app, entries };
}

function isChanged([, from, to]: Setting): boolean {
  return from !== to;
}

function wordsOf(command: OperationCommand | undefined): string | null {
  return command === undefined ? null : commandWords(command);
}

function permissionWords(permissions: Permissions, kind: RunKind): string {
  return AGENT_PERMISSION_LABELS[permissionFor(permissions, kind)];
}

function listWords(texts: readonly string[]): string | null {
  return texts.length === 0 ? null : texts.map((text) => `"${text}"`).join(", ");
}

function placeWords({ name, mark }: InstalledApp, serverName: string): string {
  return `${name} on ${serverName}, ${MARK_LABELS[mark]}`;
}
