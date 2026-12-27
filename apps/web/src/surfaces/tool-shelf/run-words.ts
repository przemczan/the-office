import type {
  ShelfToolEventKind,
  ShelfToolReadKind,
  ShelfToolRecordRun,
  ShelfToolRunEvent,
  ShelfToolRunState,
} from "@the-office/contracts";
import { fileSizeWords } from "../../shell/repository-files/repository-files-words.ts";
import { durationWords, momentWords } from "../../shell/time.ts";

const RUN_TITLES: Readonly<Record<ShelfToolRunState, string>> = {
  running: "Running in the background",
  done: "Ran in the background",
  failed: "Failed in the background",
  "stopped-by-alarm": "Stopped by the fire alarm",
  "switched-off": "Stopped, as it was switched off",
  cut: "Cut by a restart",
};

export const runTitle = ({ state }: ShelfToolRecordRun): string => RUN_TITLES[state];

/** The line under it: what it failed on, or how many events it had. */
export function runLine({ error, eventCount }: ShelfToolRecordRun): string {
  return error ? errorWords(error) : countWords(eventCount, "event");
}

/** The error with the tool's file and line, as "radar.js:12: It is broken". */
function errorWords({ message, file, line }: NonNullable<ShelfToolRecordRun["error"]>): string {
  if (file === null) return message;
  return `${file}${line === null ? "" : `:${line}`}: ${message}`;
}

/** When it started and how long it took, as "14:31, for 0.8 seconds". */
export function runTimeWords({ at, endedAt }: ShelfToolRecordRun): string {
  if (endedAt === null) return `${momentWords(at)}, still running`;
  const milliseconds = Math.max(0, Date.parse(endedAt) - Date.parse(at));
  const seconds = (milliseconds / 1000).toFixed(1);
  const long = milliseconds < 60_000 ? `${seconds} seconds` : durationWords(milliseconds);
  return `${momentWords(at)}, for ${long}`;
}

const EVENT_NAMES: Readonly<Record<Exclude<ShelfToolEventKind, "request.answered">, string>> = {
  "task.created": "Task created",
  "task.state-changed": "Task state changed",
  "task.done": "Task Done",
  "task.dropped": "Task Dropped",
  "initiative.state-changed": "Initiative state changed",
  "idea.captured": "Idea captured",
  "idea.shaped": "Idea shaped",
  "idea.dropped": "Idea dropped",
  "question.answered": "Question answered",
  "schedule.due": "Schedule due",
};

/** A drop is told as a change. */
const REQUEST_WORDS = {
  create: { name: "Request to create answered", made: "created", nothing: "nothing created" },
  change: {
    name: "Request to change answered",
    made: "changed or dropped",
    nothing: "nothing changed",
  },
  start: { name: "Request to start answered", made: "started", nothing: "nothing started" },
} as const;

/** An event kept from before tools could change work names no request, as each was a create. */
const requestOf = ({ request = "create" }: ShelfToolRunEvent) => REQUEST_WORDS[request];

export function eventName(event: ShelfToolRunEvent): string {
  return event.kind === "request.answered" ? requestOf(event).name : EVENT_NAMES[event.kind];
}

/** What follows its name: "from Ready to In progress, 14:02". */
export function eventLine(event: ShelfToolRunEvent): string {
  const { kind, from, to, at } = event;
  if (kind === "request.answered") return `${requestEndWords(event)}, ${momentWords(at)}`;
  const changes = kind === "task.state-changed" || kind === "initiative.state-changed";
  const states = [
    ...(changes && from !== undefined ? [`from ${stateName(from)}`] : []),
    ...(changes && to !== undefined ? [`to ${stateName(to)}`] : []),
  ].join(" ");
  return [states, momentWords(at)].filter((words) => words !== "").join(", ");
}

/** What came of a request: what it created, or what it changed, dropped or started, or nothing. */
function requestEndWords(event: ShelfToolRunEvent): string {
  const { made, nothing } = requestOf(event);
  return (event.created ?? event.about ?? null) === null ? nothing : made;
}

/** A state's key as its name reads: "in-progress" as "In progress". */
function stateName(state: string): string {
  const words = state.replaceAll("-", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const READ_NAMES: Readonly<Record<Exclude<ShelfToolReadKind, "stats">, string>> = {
  projects: "Project",
  tasks: "Task",
  initiatives: "Initiative",
  roadmaps: "Roadmap",
  ideas: "Idea",
  threads: "Thread",
  attachments: "Attachment",
};

/** What it read, as "3 Projects, 14 Tasks". Of Stats the count is of answers, so it isn't told. */
export function readWords({ read, repositories, installedApps }: ShelfToolRecordRun): string {
  const counts = Object.entries(READ_NAMES).flatMap(([kind, name]) => {
    const count = read[kind as keyof typeof READ_NAMES] ?? 0;
    return count === 0 ? [] : [countWords(count, name)];
  });
  const names = [
    ...repositories.map(({ name }) => name),
    ...installedApps.map(({ name, project }) => `${name} (${project})`),
  ];
  return [...counts, ...(read.stats ? ["Stats figures"] : []), ...names].join(", ") || "Nothing";
}

/** One site's requests, as "2 requests, 12 KB, 1 failed". */
export function requestsWords({
  requests,
  bytes,
  failed,
  refused,
}: ShelfToolRecordRun["requests"][number]): string {
  const words = [countWords(requests, "request"), fileSizeWords(bytes)];
  const answeredNothing = failed - refused;
  return [
    ...words,
    ...(answeredNothing > 0 ? [`${answeredNothing} failed`] : []),
    ...(refused > 0 ? [`${refused} refused, as it didn't name this site`] : []),
  ].join(", ");
}

/** Which try it was for its events: an event is given once more after a failed or cut run. */
export function triesWords(events: readonly ShelfToolRunEvent[]): string {
  const again = events.filter(({ tries }) => tries > 1).length;
  if (events.length === 1) {
    return again === 0 ? "The first for this event" : "The second for this event";
  }
  if (again === 0) return "The first for each event";
  return again === events.length
    ? "The second for each event"
    : `The second for ${again} of its ${events.length} events, the first for the rest`;
}

/** The events the tool wasn't given, or won't be again, each with why. */
export function notGivenLines({
  eventsSkipped,
  eventsDropped,
  eventsLeftOut,
}: ShelfToolRecordRun): readonly string[] {
  return [
    ...(eventsSkipped > 0
      ? [`${countWords(eventsSkipped, "event")} skipped, as two runs in a row didn't finish`]
      : []),
    ...(eventsDropped > 0
      ? [`${countWords(eventsDropped, "event")} dropped before it, as too many waited`]
      : []),
    ...(eventsLeftOut > 0
      ? [`${countWords(eventsLeftOut, "event")} left out, as the tool caused them itself`]
      : []),
  ];
}

function countWords(count: number, name: string): string {
  return `${count} ${name}${count === 1 ? "" : "s"}`;
}
