import {
  SHELF_TOOL_OTHER_SITES,
  shelfToolAccessEntry,
  type Role,
  type ShelfToolFileCounts,
  type ShelfToolGiver,
  type ShelfToolRecordAccess,
  type ShelfToolRecordCreate,
  type ShelfToolRecordEntry,
  type ShelfToolRecordQuestion,
  type ShelfToolRecordWorkChange,
} from "@the-office/contracts";
import { MENTION_KINDS } from "../../shell/mentions/mention-words.ts";
import { roleFirstName } from "../../shell/person-name.ts";
import { momentWords, sameDay } from "../../shell/time.ts";
import { runLine, runTitle } from "./run-words.ts";

export const RECORD_NAMES = { idea: "Idea", task: "Task" } as const;

/** Each thing a tool does to a Task or an Idea there: to do, doing and done, before its name. */
export const WORK_CHANGE_VERBS = {
  change: { toDo: "change", doing: "changing", done: "Changed" },
  drop: { toDo: "drop", doing: "dropping", done: "Dropped" },
  start: { toDo: "start", doing: "starting", done: "Started" },
} as const;

/** What happened, as "Created the Task “Update vite”". */
export function entryTitle(entry: ShelfToolRecordEntry): string {
  if (entry.kind === "run") return runTitle(entry);
  if (entry.kind === "access") return accessTitle(entry);
  if (entry.kind === "refused-site") {
    return entry.site === SHELF_TOOL_OTHER_SITES
      ? "Refused: other sites it didn't name"
      : `Refused: ${entry.site}, a site it didn't name`;
  }
  if (entry.kind === "files") return "Changed its files";
  if (entry.kind === "secret") return `Used the secret ${entry.name} for ${entry.site}`;
  if (entry.kind === "notification") return `Told everyone “${entry.text}”`;
  if (entry.kind === "question") return questionTitle(entry);
  if (entry.kind === "work-change") return workChangeTitle(entry);
  const { record, title, state } = entry;
  const name = RECORD_NAMES[record];
  // A refused one may have had none.
  const named = title.trim() === "" ? `${name} with no title` : `${name} “${title}”`;
  switch (state) {
    case "created":
      return `Created the ${named}`;
    case "asked":
    case "declined":
      return `Asked to create the ${named}`;
    case "refused":
      return `Refused: the ${named}`;
  }
}

function workChangeTitle({ record, of, title, state }: ShelfToolRecordWorkChange): string {
  const { toDo, doing, done } = WORK_CHANGE_VERBS[record];
  const name = RECORD_NAMES[of];
  // The Office found none for the tool, so it was refused.
  if (title === null)
    return `Refused: ${doing} ${of === "task" ? "a Task" : "an Idea"} it can't reach`;
  const named = `the ${name} “${title}”`;
  switch (state) {
    case "made":
      return `${done} ${named}`;
    case "asked":
    case "declined":
      return `Asked to ${toDo} ${named}`;
    case "refused":
      return `Refused: ${doing} ${named}`;
  }
}

/** How much of a question a title shows. */
const QUESTION_START = 120;

/** The start of a question, which may be as long as a page, on one line. */
export function questionStart(question: string): string {
  const [line = ""] = question.trim().split("\n", 1);
  if (line.length <= QUESTION_START && line === question.trim()) return line;
  return `${line.slice(0, QUESTION_START).trimEnd()}…`;
}

function questionTitle(entry: ShelfToolRecordQuestion): string {
  const { state, person } = entry;
  const question = questionStart(entry.question);
  switch (state) {
    case "asked":
    case "declined":
      return `Asked to put a question to ${person.name}: “${question}”`;
    case "refused":
      return question === ""
        ? `Refused: an empty question to ${person.name}`
        : `Refused: the question to ${person.name} “${question}”`;
    default:
      return `Asked ${person.name} “${question}”`;
  }
}

/** What was given, as "Gave access: Read Tasks, api.example.com". */
function accessTitle(entry: ShelfToolRecordAccess): string {
  const given = givenWords(entry);
  if (entry.allowedVersion) return `Allowed version ${entry.version}`;
  return `Gave access: ${given.join(", ")}`;
}

/** Each row and site given, by its title or name. */
export function givenWords({ rows, sites }: ShelfToolRecordAccess): readonly string[] {
  return [
    ...rows.map(({ key }) => shelfToolAccessEntry(key).title),
    ...(sites === "whole-internet" ? ["the whole internet"] : sites),
  ];
}

/** Who gave it: a user by their name, a person by theirs. */
export function giverName(
  { roleKey, user }: ShelfToolGiver,
  roles: readonly Role[] | undefined,
): string {
  return roleKey === null ? (user ?? "a user") : roleFirstName(roleKey, roles);
}

/** Who gave it, with the user who asked a person to: "Andy, asked by Ann". */
export function giverWords(giver: ShelfToolGiver, roles: readonly Role[] | undefined): string {
  const name = giverName(giver, roles);
  return giver.roleKey !== null && giver.user !== null ? `${name}, asked by ${giver.user}` : name;
}

/** The line under it: who answered, or why it was refused. `roles` names the person who gave access. */
export function entryLine(entry: ShelfToolRecordEntry, roles: readonly Role[] | undefined): string {
  if (entry.kind === "access") {
    const by = `By ${giverWords(entry.givenBy, roles)}.`;
    return entry.allowedVersion ? `${by} ${givenWords(entry).join(", ") || "Nothing more"}` : by;
  }
  if (entry.kind === "run") return runLine(entry);
  if (entry.kind === "refused-site" || entry.kind === "secret") {
    return [`Version ${entry.version}, open by ${entry.openedBy}.`, timesWords(entry)]
      .filter((words) => words !== undefined)
      .join(" ");
  }
  if (entry.kind === "files") {
    return `${fileCountWords(entry.files)}. Version ${entry.version}, open by ${entry.openedBy}`;
  }
  if (entry.kind === "notification") return whereWords(entry);
  if (entry.kind === "question") return questionLine(entry);
  const { state, answered, refusal } = entry;
  if (state === "asked") return NOT_ANSWERED;
  if (state === "refused") {
    return [refusal, timesWords(entry)].filter((words) => words !== undefined).join(" ");
  }
  if (answered)
    return state === "declined" ? `Declined by ${answered.by}` : `Allowed by ${answered.by}`;
  return whereWords(entry);
}

/** How each question stands; one refused says why instead. */
const QUESTION_STATES: Readonly<
  Record<Exclude<ShelfToolRecordQuestion["state"], "refused">, string>
> = {
  asked: "Not allowed yet",
  declined: "Declined",
  answering: "Being answered",
  answered: "Answered",
  stopped: "Stopped",
  failed: "Failed",
};

function questionLine(entry: ShelfToolRecordQuestion): string {
  const { state, refusal, allowed } = entry;
  if (state === "refused") {
    return [refusal, timesWords(entry)].filter((words) => words != null).join(" ");
  }
  if (state === "declined" && allowed) return `Declined by ${allowed.by}`;
  return `${QUESTION_STATES[state]}. ${whereWords(entry)}`;
}

function whereWords({
  version,
  openedBy,
}: Pick<ShelfToolRecordCreate, "version" | "openedBy">): string {
  return `Version ${version}, ${openedBy === null ? "in the background" : `open by ${openedBy}`}`;
}

/** "3 written, 1 deleted", without what counts none. */
export function fileCountWords({ written, moved, deleted }: ShelfToolFileCounts): string {
  return [
    { count: written, words: "written" },
    { count: moved, words: "moved" },
    { count: deleted, words: "deleted" },
  ]
    .filter(({ count }) => count > 0)
    .map(({ count, words }) => `${count} ${words}`)
    .join(", ");
}

export const NOT_ANSWERED = "Not answered";

/** How the user answered it, when it was asked first. */
export function answerWords({
  state,
  answered,
}: ShelfToolRecordCreate | ShelfToolRecordWorkChange): string | undefined {
  if (state === "asked") return NOT_ANSWERED;
  if (!answered) return undefined;
  const how = state === "declined" ? "declined it" : "allowed it";
  return `${answered.by} ${how}, ${momentWords(answered.at)}`;
}

/** Who allowed or declined a question that was asked first. */
export function allowedWords({ state, allowed }: ShelfToolRecordQuestion): string | undefined {
  if (state === "asked") return QUESTION_STATES.asked;
  if (!allowed) return undefined;
  const how = state === "declined" ? "declined it" : "allowed it";
  return `${allowed.by} ${how}, ${momentWords(allowed.at)}`;
}

/** What came of a question that was put; undefined for one never put. */
export function questionEndWords({ state, person }: ShelfToolRecordQuestion): string | undefined {
  switch (state) {
    case "answering":
      return `${person.name} is answering`;
    case "answered":
      return `${person.name} answered, and the tool got the answer`;
    case "stopped":
      return `${person.name} was stopped, so the tool got no answer`;
    case "failed":
      return `${person.name} couldn't answer`;
    case "asked":
    case "declined":
    case "refused":
      return undefined;
  }
}

const QUESTION_ICONS: Readonly<Record<ShelfToolRecordQuestion["state"], string>> = {
  asked: "hourglass",
  declined: "circle-x",
  answering: "message-circle",
  answered: "message-circle",
  stopped: "square",
  failed: "circle-alert",
  refused: "ban",
};

const WORK_CHANGE_ICONS: Readonly<Record<ShelfToolRecordWorkChange["record"], string>> = {
  change: "pencil",
  drop: "trash-2",
  start: "play",
};

/** How often it was refused for the same reason, when more than once. */
export function timesWords({ times }: { readonly times: number }): string | undefined {
  return times > 1 ? `${times} times.` : undefined;
}

export function entryIcon(entry: ShelfToolRecordEntry): string {
  if (entry.kind === "run") return "zap";
  if (entry.kind === "refused-site") return "ban";
  if (entry.kind === "files") return "folder";
  if (entry.kind === "secret") return "key";
  if (entry.kind === "access") return "shield-check";
  if (entry.kind === "notification") return "bell";
  if (entry.kind === "question") return QUESTION_ICONS[entry.state];
  switch (entry.state) {
    case "created":
      return MENTION_KINDS[entry.record].icon;
    case "made":
      return WORK_CHANGE_ICONS[entry.record];
    case "asked":
      return "hourglass";
    case "declined":
      return "circle-x";
    case "refused":
      return "ban";
  }
}

/** The entries, newest first, under each day they happened on. */
export function entriesByDay(
  entries: readonly ShelfToolRecordEntry[],
): readonly (readonly [ShelfToolRecordEntry, ...ShelfToolRecordEntry[]])[] {
  const days: [ShelfToolRecordEntry, ...ShelfToolRecordEntry[]][] = [];
  for (const entry of entries) {
    const day = days.at(-1);
    if (day && sameDay(day[0].at, entry.at)) day.push(entry);
    else days.push([entry]);
  }
  return days;
}
