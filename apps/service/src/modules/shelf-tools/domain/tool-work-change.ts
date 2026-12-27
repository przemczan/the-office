import { storableText } from "./background-run.js";
import type { UserMention } from "./shelf-tool.js";
import { accessOfCall } from "./tool-access.js";
import type { ToolCallRefusalCode } from "./tool-call.js";
import type { CreateSource } from "./tool-create.js";

// What a tool changes, drops and starts of The Office's work (spec §2.19.1, "Changing work" and
// "Starting work").

export type WorkChangeKind = "change" | "drop" | "start";
export type ChangedRecord = "task" | "idea";

/** A field as the tool read it, and as it would be. */
export interface FieldChange<Value> {
  readonly from: Value;
  readonly to: Value;
}

/** The fields a change is of, a Task's and an Idea's together. */
export interface ChangedFields {
  readonly title?: FieldChange<string> | undefined;
  readonly description?: FieldChange<string> | undefined;
  readonly notes?: FieldChange<string> | undefined;
  readonly priority?: FieldChange<"high" | "normal" | "low"> | undefined;
  readonly tags?: FieldChange<readonly string[]> | undefined;
}

/** Which record a call is about, whatever id the tool gave, and what it does to it. */
export type AskedWorkChange =
  | {
      readonly record: "change";
      readonly of: ChangedRecord;
      readonly id: string;
      readonly change: ChangedFields;
    }
  | { readonly record: "drop"; readonly of: ChangedRecord; readonly id: string }
  | { readonly record: "start"; readonly of: "task"; readonly id: string };

/** The call by which a tool changes, drops or starts a record. */
export interface OfficeWorkChange {
  readonly call: "work-change";
  readonly asked: AskedWorkChange;
}

/** The same with the record it is about, as The Office has it. */
export type WorkChangeContent = AskedWorkChange & {
  readonly title: string;
  /** Null for an Office-wide Idea. */
  readonly projectId: string | null;
};

/** What it needs allowed, and what its refusal says after "This tool may not". */
export function accessToChange({
  record,
  of,
}: Pick<AskedWorkChange, "record" | "of">): ReturnType<typeof accessOfCall> {
  return accessOfCall(record === "start" ? "start.task" : `${record}.${of}`);
}

/** The kinds that share a limit, and an access row, with this one. */
export function kindsLimitedWith(record: WorkChangeKind): readonly WorkChangeKind[] {
  return record === "start" ? ["start"] : ["change", "drop"];
}

/** Spec §2.19.1, "Powers' limits": those asked first included. */
export function workChangesAnHour(record: WorkChangeKind): number {
  return record === "start" ? 20 : 60;
}

export function isEmptyChange(asked: AskedWorkChange): boolean {
  return (
    asked.record === "change" &&
    Object.values(asked.change).every((field: unknown) => field === undefined)
  );
}

/** The call as it can be kept: a tool may cut its text anywhere, in half a character too. */
export function storableWorkChange(asked: AskedWorkChange): AskedWorkChange {
  const id = storableText(asked.id);
  if (asked.record !== "change") return { ...asked, id };
  const { title, description, notes, tags, priority } = asked.change;
  return {
    ...asked,
    id,
    change: {
      ...(title && { title: storableField(title) }),
      ...(description && { description: storableField(description) }),
      ...(notes && { notes: storableField(notes) }),
      ...(priority && { priority }),
      ...(tags && { tags: { from: tags.from.map(storableText), to: tags.to.map(storableText) } }),
    },
  };
}

function storableField({ from, to }: FieldChange<string>): FieldChange<string> {
  return { from: storableText(from), to: storableText(to) };
}

/** A change, drop or start the user answers first; the tool's call waits meanwhile. */
export class WorkChangeAskedFirst {
  constructor(
    readonly id: string,
    readonly content: WorkChangeContent,
  ) {}
}

/**
 * How it stands in the tool's record: `asked` until the user answers, and `made` from just before
 * Work makes it, so none is ever made unrecorded.
 */
export type WorkChangeState = "asked" | "made" | "declined" | "refused";

/** One that counts toward the limit: made at once, or asked first. */
export interface NewWorkChange extends CreateSource {
  readonly id: string;
  readonly content: WorkChangeContent;
  readonly state: "asked" | "made";
  readonly at: Date;
}

/** One The Office refused, joined to the last one of its kind refused for the same reason. */
export interface RefusedWorkChange extends CreateSource {
  readonly record: WorkChangeKind;
  readonly of: ChangedRecord;
  readonly recordId: string;
  /** Null for a record The Office didn't find. */
  readonly title: string | null;
  readonly code: ToolCallRefusalCode;
  readonly refusal: string;
  readonly at: Date;
}

/** One change, drop or start in the tool's record. */
export interface WorkChangeEntry {
  readonly id: string;
  readonly record: WorkChangeKind;
  readonly of: ChangedRecord;
  readonly recordId: string;
  readonly title: string | null;
  readonly change: ChangedFields | null;
  readonly state: WorkChangeState;
  readonly version: number;
  readonly openedBy: UserMention | null;
  /** The last time, for one refused more than once. */
  readonly at: Date;
  readonly firstAt: Date;
  readonly times: number;
  readonly answered: { readonly by: UserMention; readonly at: Date } | null;
  readonly refusal: string | null;
}

/** One asked first in the background, which waits for a user. */
export interface WaitingWorkChange {
  readonly toolId: string;
  readonly id: string;
  readonly content: WorkChangeContent;
  readonly askedAt: Date;
}
