import type {
  ShelfToolBackground,
  ShelfToolBackgroundStop,
  ShelfToolEventKind,
} from "@the-office/contracts";
import { clockOf, dayLineWords } from "../../shell/time.ts";

/** Each event as what sets a background part off, after "when". */
const WHEN: Readonly<Record<ShelfToolEventKind, string>> = {
  "task.created": "a Task is created",
  "task.state-changed": "a Task's state changes",
  "task.done": "a Task is Done",
  "task.dropped": "a Task is Dropped",
  "initiative.state-changed": "an Initiative's state changes",
  "idea.captured": "an Idea is captured",
  "idea.shaped": "an Idea is shaped",
  "idea.dropped": "an Idea is dropped",
  "schedule.due": "its times come",
  "request.answered": "you answer what it asked first",
  "question.answered": "a question it put to a person ends",
};
const EITHER = new Intl.ListFormat("en", { type: "disjunction" });

/** What sets a background part off, as "when a Task is Done or an Idea is captured". */
export function setOffWords(events: readonly ShelfToolEventKind[]): string {
  return `when ${EITHER.format(events.map((kind) => WHEN[kind]))}`;
}

const STOP_REASONS: Readonly<Record<ShelfToolBackgroundStop, string>> = {
  failing: "after 5 failed runs in a row.",
  "too-often": "after 100 runs within an hour.",
};

/** When and why The Office stopped it: "Its background part was stopped today at 03:12,". */
export function stopWords({ why, at }: NonNullable<ShelfToolBackground["stopped"]>): {
  readonly when: string;
  readonly why: string;
} {
  const day = dayLineWords(at);
  const on = day === "Today" || day === "Yesterday" ? day.toLowerCase() : `on ${day}`;
  return {
    when: `Its background part was stopped ${on} at ${clockOf(at)},`,
    why: STOP_REASONS[why],
  };
}
