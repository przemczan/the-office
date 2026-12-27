import {
  BACKGROUND_ACCESS,
  DECLARED_ACCESS_KEYS,
  FILES_ACCESS,
  FILES_SETTINGS,
  SCHEDULE_ACCESS,
  isAccessKey,
  type AskedAccess,
} from "./tool-access.js";
import {
  isPrivateReading,
  siteNameProblems,
  type IsPrivateReading,
  type NamedSites,
} from "./named-sites.js";
import {
  accessOfEvent,
  DECLARED_EVENT_KINDS,
  isDeclaredEventKind,
  SCHEDULE_DUE,
  type ToolEventKind,
} from "./tool-event.js";
import { secretProblems, type DeclaredSecret, type DeclaredSecrets } from "./tool-secret.js";
import { textOf, type ToolFile } from "./tool-files.js";
import { EVERY_DAY, inOrder, scheduleProblems, type ToolSchedule } from "./tool-schedule.js";

export const DECLARATION_FILE = "tool.json";

/** The newest version of the declaration, `office.js` and `office.css` together. */
export const NEWEST_FORMAT = 1;

/** What runs while the tool is closed (spec §2.19, "Background running"). */
export interface BackgroundPart {
  /** The path of the script that runs. */
  readonly file: string;
  /** The events that set it off; it has some, a schedule or both. */
  readonly events: readonly ToolEventKind[];
  /** The times it suggests, which a user sets; null for none. */
  readonly schedule: ToolSchedule | null;
}

/** A Tool version's declaration, its file `tool.json` (spec §2.19, "The declaration"). */
export interface Declaration {
  readonly format: number;
  /** The path of the HTML file that opens. */
  readonly page: string;
  /** The shape its saved data has. */
  readonly dataFormat: number;
  /** What it asks for, each with the tool's reason; those of `background` and its schedule are their `why`. */
  readonly access: AskedAccess;
  readonly background: BackgroundPart | null;
  /** The internet sites it names, which hold the tool to them (spec §2.19.1, "Named sites"). */
  readonly sites: NamedSites;
  /** The secrets the user types for it, by name (spec §2.19.1, "Secrets"). */
  readonly secrets: DeclaredSecrets;
}

/** What a `tool.json` that leaves a field out declares. */
export const DECLARATION_DEFAULTS = {
  dataFormat: 1,
  access: {},
  background: null,
  sites: null,
  secrets: {},
} as const satisfies Partial<Declaration>;

export type DeclarationRead =
  | { readonly declaration: Declaration }
  | { readonly declaration?: undefined; readonly problems: readonly string[] };

const REASON_LENGTH = 200;
/** The most a whole number of the database holds. */
const HIGHEST_DATA_FORMAT = 2 ** 31 - 1;

const FIELDS: readonly string[] = [
  "format",
  "page",
  "dataFormat",
  "access",
  "background",
  "sites",
  "secrets",
];
const FILES_FIELDS: readonly string[] = ["setting", "why"];
const BACKGROUND_FIELDS: readonly string[] = ["file", "events", "why", "schedule"];
const SCHEDULE_FIELDS: readonly string[] = ["times", "weekdays", "every", "why"];

/**
 * The declaration among `files`, or every problem with it. A field this release doesn't know is
 * refused by its name, so no version holds one that a later release gives a meaning.
 */
export function readDeclaration(
  files: readonly ToolFile[],
  isPrivate: IsPrivateReading = isPrivateReading,
): DeclarationRead {
  const file = files.find(({ path }) => path === DECLARATION_FILE);
  if (file === undefined) {
    return { problems: [`The tool has no ${DECLARATION_FILE}, its declaration.`] };
  }
  const given = parsedObject(textOf(file));
  if (given === undefined) return { problems: [`${DECLARATION_FILE} isn't a JSON object.`] };

  const {
    format,
    page,
    dataFormat = DECLARATION_DEFAULTS.dataFormat,
    access = DECLARATION_DEFAULTS.access,
    background,
    sites,
    secrets = DECLARATION_DEFAULTS.secrets,
  } = given;
  const problems = Object.keys(given)
    .filter((field) => !FIELDS.includes(field))
    .map((field) => `${DECLARATION_FILE} has "${field}", which this Office doesn't know.`);
  if (typeof format !== "number" || !Number.isInteger(format) || format < 1) {
    problems.push(`${DECLARATION_FILE} needs "format", a whole number such as ${NEWEST_FORMAT}.`);
  } else if (format > NEWEST_FORMAT) {
    problems.push(
      `This Office knows no format newer than ${NEWEST_FORMAT}, and "format" is ${format}.`,
    );
  }
  if (typeof page !== "string" || !page.toLowerCase().endsWith(".html")) {
    problems.push(`${DECLARATION_FILE} needs "page", the path of the .html file that opens.`);
  } else if (!files.some(({ path }) => path === page)) {
    problems.push(`${DECLARATION_FILE} names the page ${page}, which isn't in the tool.`);
  }
  if (!isDataFormat(dataFormat)) {
    problems.push(`"dataFormat" in ${DECLARATION_FILE} is a whole number from 1.`);
  }
  problems.push(...accessProblems(access), ...sitesProblems(sites));
  if (sites === undefined && isObject(access) && Object.keys(access).some(isPrivate)) {
    problems.push(
      `A tool that reads private things names the sites it uses. Give ${DECLARATION_FILE} "sites", {} for none.`,
    );
  }
  problems.push(...declaredSecretProblems(secrets, sites, access));
  if (background === undefined) {
    return problems.length > 0
      ? { problems }
      : {
          declaration: {
            format,
            page,
            dataFormat,
            access,
            background: null,
            sites: sites ?? null,
            secrets: writtenSecrets(secrets),
          } as Declaration,
        };
  }
  problems.push(...backgroundProblems(background, isObject(access) ? access : {}, files));
  if (problems.length > 0) return { problems };
  const { file: script, events = [], why, schedule } = background as WrittenBackground;
  return {
    declaration: {
      format,
      page,
      dataFormat,
      access: {
        ...(access as AskedAccess),
        ...(why !== undefined && { [BACKGROUND_ACCESS]: why }),
        ...(schedule && { [SCHEDULE_ACCESS]: schedule.why }),
      },
      background: { file: script, events, schedule: schedule ? scheduleOf(schedule) : null },
      sites: sites ?? null,
      secrets: writtenSecrets(secrets),
    } as Declaration,
  };
}

/** `background` as `tool.json` writes it, once it has no problem. */
interface WrittenBackground {
  readonly file: string;
  readonly events?: readonly ToolEventKind[];
  readonly why?: string;
  readonly schedule?: WrittenSchedule & { readonly why: string };
}

interface WrittenSchedule {
  readonly times?: readonly string[];
  readonly weekdays?: ToolScheduleWeekdays;
  readonly every?: number;
}

type ToolScheduleWeekdays = Extract<ToolSchedule, { kind: "times-of-day" }>["weekdays"];

function scheduleOf({ times = [], weekdays = EVERY_DAY, every }: WrittenSchedule): ToolSchedule {
  return every === undefined
    ? inOrder({ kind: "times-of-day", times, weekdays })
    : { kind: "every", minutes: every };
}

/** Every problem with `background`, beside what `access` asks for. */
function backgroundProblems(
  background: unknown,
  access: Readonly<Record<string, unknown>>,
  files: readonly ToolFile[],
): string[] {
  if (!isObject(background)) {
    return [
      `"background" in ${DECLARATION_FILE} is an object of "file" with "events" and "why", "schedule", or both.`,
    ];
  }
  const { file, events, why, schedule } = background;
  const problems = Object.keys(background)
    .filter((field) => !BACKGROUND_FIELDS.includes(field))
    .map((field) => `"background" has "${field}", which this Office doesn't know.`);
  if (typeof file !== "string" || !/\.m?js$/i.test(file)) {
    problems.push(`"background" needs "file", the path of the .js file that runs.`);
  } else if (!files.some(({ path }) => path === file)) {
    problems.push(`"background" names the file ${file}, which isn't in the tool.`);
  }
  if (schedule !== undefined) problems.push(...writtenScheduleProblems(schedule));
  if (events === undefined && schedule !== undefined) {
    return why === undefined
      ? problems
      : [...problems, `"why" in "background" is the reason for "events", which it has none of.`];
  }
  if (!isReason(why)) {
    problems.push(
      `"background" needs "why", its reason, one line of at most ${REASON_LENGTH} characters.`,
    );
  }
  if (!Array.isArray(events) || events.length === 0) {
    return [
      ...problems,
      `"background" needs "events", a list of what sets it off, or a "schedule".`,
    ];
  }
  if (new Set(events).size < events.length) {
    problems.push(`"background" names an event more than once.`);
  }
  return [...problems, ...events.flatMap((kind: unknown) => eventProblems(kind, access))];
}

const SCHEDULE_FORM = `"schedule" in "background" is { "times": ["06:00"], "weekdays": [1, 5], "why": "To be ready by the morning." }, from 1 for Monday to 7 for Sunday, every day without "weekdays", or { "every": 60, "why": "…" } in minutes.`;

function writtenScheduleProblems(schedule: unknown): string[] {
  if (!isObject(schedule)) return [SCHEDULE_FORM];
  const { times, weekdays, every, why } = schedule;
  const isForm =
    every === undefined
      ? isListOf(times, "string") && (weekdays === undefined || isListOf(weekdays, "number"))
      : typeof every === "number" && times === undefined && weekdays === undefined;
  return [
    ...Object.keys(schedule)
      .filter((field) => !SCHEDULE_FIELDS.includes(field))
      .map((field) => `"schedule" has "${field}", which this Office doesn't know.`),
    ...(isReason(why)
      ? []
      : [`"schedule" needs "why", its reason, one line of at most ${REASON_LENGTH} characters.`]),
    ...(isForm
      ? scheduleProblems(scheduleOf(schedule as WrittenSchedule)).map(
          (problem) => `"schedule" can't be kept: ${problem}`,
        )
      : [SCHEDULE_FORM]),
  ];
}

function isListOf(value: unknown, type: "string" | "number"): boolean {
  return Array.isArray(value) && value.every((each) => typeof each === type);
}

function eventProblems(kind: unknown, access: Readonly<Record<string, unknown>>): string[] {
  if (kind === SCHEDULE_DUE) {
    return [`"background" has ${SCHEDULE_DUE} by its "schedule", not in "events".`];
  }
  if (!isDeclaredEventKind(kind)) {
    return [
      `"background" names the event ${JSON.stringify(kind)}, which this Office doesn't know. The events are: ${DECLARED_EVENT_KINDS.join(", ")}.`,
    ];
  }
  const needed = accessOfEvent(kind);
  return needed === undefined || access[needed] !== undefined
    ? []
    : [`The event ${kind} needs "${needed}" in "access".`];
}

function isDataFormat(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 1 && Number(value) <= HIGHEST_DATA_FORMAT;
}

function accessProblems(access: unknown): string[] {
  if (!isObject(access)) {
    return [`"access" in ${DECLARATION_FILE} is an object of what the tool asks for.`];
  }
  return Object.entries(access).flatMap(([key, reason]) => {
    if (key === BACKGROUND_ACCESS) {
      return [`${DECLARATION_FILE} asks for "${key}" by its "background", not in "access".`];
    }
    if (key === SCHEDULE_ACCESS) {
      return [
        `${DECLARATION_FILE} asks for "${key}" by the "schedule" in its "background", not in "access".`,
      ];
    }
    if (!isAccessKey(key)) {
      return [
        `${DECLARATION_FILE} asks for "${key}", which this Office doesn't know. A tool may ask for: ${DECLARED_ACCESS_KEYS.join(", ")}.`,
      ];
    }
    if (key === FILES_ACCESS) return isAskedFiles(reason) ? [] : [FILES_FORM];
    return isReason(reason)
      ? []
      : [
          `${DECLARATION_FILE} needs a reason for "${key}", one line of at most ${REASON_LENGTH} characters.`,
        ];
  });
}

const FILES_FORM = `"${FILES_ACCESS}" in "access" is { "setting": "read-and-write", "why": "To keep the reports." }: both are needed and nothing else, "setting" is ${FILES_SETTINGS.map((setting) => `"${setting}"`).join(" or ")}, and "why" is one line of at most ${REASON_LENGTH} characters.`;

function isAskedFiles(given: unknown): boolean {
  return (
    isObject(given) &&
    Object.keys(given).every((field) => FILES_FIELDS.includes(field)) &&
    FILES_SETTINGS.some((setting) => setting === given["setting"]) &&
    isReason(given["why"])
  );
}

function sitesProblems(sites: unknown): string[] {
  if (sites === undefined) return [];
  if (!isObject(sites)) {
    return [`"sites" in ${DECLARATION_FILE} is an object of each site with its reason.`];
  }
  return [
    ...siteNameProblems(Object.keys(sites)),
    ...Object.entries(sites).flatMap(([site, reason]) =>
      isReason(reason)
        ? []
        : [
            `${DECLARATION_FILE} needs a reason for the site "${site}", one line of at most ${REASON_LENGTH} characters.`,
          ],
    ),
  ];
}

function declaredSecretProblems(secrets: unknown, sites: unknown, access: unknown): string[] {
  if (!isObject(secrets)) {
    return [`"secrets" in ${DECLARATION_FILE} is an object of each secret by its name.`];
  }
  return [
    ...secretProblems(
      secrets,
      isObject(sites) ? Object.keys(sites) : undefined,
      isObject(access) && access["reach-home-network"] !== undefined,
    ),
    ...Object.entries(secrets).flatMap(([name, secret]) =>
      isObject(secret) && !isReason(secret["why"])
        ? [
            `The secret ${JSON.stringify(name)} needs "why", its reason, one line of at most ${REASON_LENGTH} characters.`,
          ]
        : [],
    ),
  ];
}

/** `secrets` with what they leave out, once they have no problem. */
function writtenSecrets(secrets: unknown): DeclaredSecrets {
  return Object.fromEntries(
    Object.entries(
      secrets as Readonly<Record<string, Omit<DeclaredSecret, "before"> & { before?: string }>>,
    ).map(([name, secret]) => [name, { ...secret, before: secret.before ?? "" }]),
  );
}

function isReason(reason: unknown): reason is string {
  return (
    typeof reason === "string" &&
    reason.trim() !== "" &&
    reason.length <= REASON_LENGTH &&
    !/[\r\n]/.test(reason)
  );
}

function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parsedObject(text: string): Readonly<Record<string, unknown>> | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return isObject(value) ? value : undefined;
  } catch {
    return undefined;
  }
}
