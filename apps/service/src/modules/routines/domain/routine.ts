import { RoutineRefused } from "./routine-refused.js";
import { scheduleProblems, type Schedule } from "./schedule.js";

export type RoutineTaskKind = "feature" | "bug" | "chore";
export type RoutinePriority = "high" | "normal" | "low";
export type RoutinePublishing = "waits-for-you" | "on-its-own";

/** The use of an engine past which a Routine's Task waits, in % of the measure the engine has. */
export interface UsageCap {
  readonly fiveHour: number;
  readonly sevenDay: number;
  /** Of the engine's Daily cap, on an engine with no usage windows. */
  readonly dailyCap: number;
}

/** What a user sets on a Routine (spec 2.20, "Routine"). */
export interface RoutineFields {
  readonly title: string;
  readonly description: string;
  readonly kind: RoutineTaskKind;
  readonly priority: RoutinePriority;
  readonly plan: string;
  readonly filesToChange: readonly string[];
  readonly definitionOfDone: readonly string[];
  readonly pipelineId: string;
  readonly schedule: Schedule;
  readonly usageCap: UsageCap;
  readonly publishing: RoutinePublishing;
  readonly autoMode: boolean;
}

export interface RoutineUser {
  readonly userId: string;
  readonly name: string;
}

export interface Confirmation {
  readonly by: RoutineUser;
  readonly at: Date;
}

/** A Task template with a schedule, belonging to one Project. */
export interface Routine extends RoutineFields {
  readonly id: string;
  readonly projectId: string;
  /** Since when it is On: a time that passed before is no missed run. Undefined while it is Off. */
  readonly onSince: Date | undefined;
  /** Undefined while its Plan, Definition of Done and Pipeline are Not confirmed as they are. */
  readonly confirmation: Confirmation | undefined;
  /** When the Plan, its files to change, the Definition of Done or the Pipeline last changed. */
  readonly confirmablePartsSavedAt: Date;
  /** Every few weeks or months counts from the first due time after this. */
  readonly scheduleSavedAt: Date;
}

/** A new Routine's fields until chosen (spec 2.20, Defaults); its Pipeline is its Project's. */
export const NEW_ROUTINE_FIELDS: Omit<RoutineFields, "title" | "pipelineId"> = {
  description: "",
  kind: "chore",
  priority: "normal",
  plan: "",
  filesToChange: [],
  definitionOfDone: [],
  schedule: { kind: "days-of-the-week", weekdays: [1], everyWeeks: 1, time: "06:00" },
  usageCap: { fiveHour: 50, sevenDay: 80, dailyCap: 50 },
  publishing: "waits-for-you",
  autoMode: true,
};

const CAP = { min: 5, max: 100, step: 5 };

/** A new Routine, Off and Not confirmed; throws RoutineRefused for fields that can't be saved. */
export function newRoutine(
  id: string,
  projectId: string,
  fields: RoutineFields,
  now: Date,
): Routine {
  const written = writtenFields(fields);
  refuseWith(fieldsProblems(written));
  return {
    id,
    projectId,
    ...written,
    onSince: undefined,
    confirmation: undefined,
    confirmablePartsSavedAt: now,
    scheduleSavedAt: now,
  };
}

/**
 * The Routine with its fields changed; the same Routine when nothing changes. A change to what
 * Confirm covers leaves it Not confirmed and Off, and so does any change an Agent makes.
 */
export function changedRoutine(
  routine: Routine,
  changes: Partial<RoutineFields>,
  { byAgent, now }: { readonly byAgent: boolean; readonly now: Date },
): Routine {
  const written = writtenFields({ ...fieldsOf(routine), ...changes });
  refuseWith(fieldsProblems(written));
  if (same(written, fieldsOf(routine))) return routine;
  const partsChanged = !same(confirmableParts(written), confirmableParts(routine));
  return {
    ...routine,
    ...written,
    ...(partsChanged && { confirmablePartsSavedAt: now }),
    ...(!same(written.schedule, routine.schedule) && { scheduleSavedAt: now }),
    ...((partsChanged || byAgent) && { confirmation: undefined, onSince: undefined }),
  };
}

/**
 * The Routine confirmed by the user who read its parts as saved at `readPartsSavedAt`; refused
 * when they were saved again since, or while one is missing.
 */
export function confirmedRoutine(
  routine: Routine,
  confirmation: Confirmation,
  readPartsSavedAt: Date,
): Routine {
  if (routine.confirmablePartsSavedAt.getTime() !== readPartsSavedAt.getTime()) {
    throw new RoutineRefused([
      "Its Plan, Definition of Done or Pipeline changed since you opened it: read them again, then confirm.",
    ]);
  }
  refuseWith(missingParts(routine));
  return routine.confirmation ? routine : { ...routine, confirmation };
}

/** The Routine On from `now`; whoever switches it weighs `switchOnProblems` and its Pipeline first. */
export function switchedOn(routine: Routine, now: Date): Routine {
  refuseWith(switchOnProblems(routine));
  return routine.onSince ? routine : { ...routine, onSince: now };
}

export function switchedOff(routine: Routine): Routine {
  return routine.onSince ? { ...routine, onSince: undefined } : routine;
}

/** What the Routine itself lacks to be switched on, in the UI's words. */
export function switchOnProblems(routine: Routine): string[] {
  const missing = missingParts(routine);
  if (missing.length > 0) return missing;
  return routine.confirmation
    ? []
    : ["Its Plan, Definition of Done and Pipeline aren't confirmed: confirm them first."];
}

export function fieldsOf(routine: RoutineFields): RoutineFields {
  return {
    title: routine.title,
    description: routine.description,
    kind: routine.kind,
    priority: routine.priority,
    plan: routine.plan,
    filesToChange: routine.filesToChange,
    definitionOfDone: routine.definitionOfDone,
    pipelineId: routine.pipelineId,
    schedule: routine.schedule,
    usageCap: routine.usageCap,
    publishing: routine.publishing,
    autoMode: routine.autoMode,
  };
}

function missingParts({ plan, definitionOfDone }: RoutineFields): string[] {
  return [
    ...(plan === "" ? ["It has no Plan: write one first."] : []),
    ...(definitionOfDone.length === 0 ? ["It has no Definition of Done: write one first."] : []),
  ];
}

function confirmableParts({ plan, filesToChange, definitionOfDone, pipelineId }: RoutineFields) {
  return { plan, filesToChange, definitionOfDone, pipelineId };
}

/** The fields as kept: texts trimmed, empty statements and paths left out, weekdays in order. */
function writtenFields(fields: RoutineFields): RoutineFields {
  const { schedule } = fields;
  return {
    ...fields,
    title: fields.title.trim(),
    description: fields.description.trim(),
    plan: fields.plan.trim(),
    filesToChange: [...new Set(trimmed(fields.filesToChange))],
    definitionOfDone: trimmed(fields.definitionOfDone),
    schedule:
      schedule.kind === "days-of-the-week"
        ? { ...schedule, weekdays: [...new Set(schedule.weekdays)].toSorted((a, b) => a - b) }
        : schedule,
  };
}

function trimmed(texts: readonly string[]): string[] {
  return texts.map((text) => text.trim()).filter((text) => text !== "");
}

function fieldsProblems({ title, filesToChange, schedule, usageCap }: RoutineFields): string[] {
  const outside = filesToChange.filter((path) => path.split("/").includes(".."));
  const caps = [usageCap.fiveHour, usageCap.sevenDay, usageCap.dailyCap];
  return [
    ...(title === "" ? ["A Routine needs a title."] : []),
    ...(outside.length > 0
      ? [`Files to change stay inside the repository: ${outside.join(", ")}.`]
      : []),
    ...scheduleProblems(schedule),
    ...(caps.every(isCap)
      ? []
      : [`A usage cap is ${CAP.min}% to ${CAP.max}%, in steps of ${CAP.step}.`]),
  ];
}

function isCap(cap: number): boolean {
  return cap >= CAP.min && cap <= CAP.max && cap % CAP.step === 0;
}

function refuseWith(problems: readonly string[]): void {
  if (problems.length > 0) throw new RoutineRefused(problems);
}

/** Whether two values of plain data hold the same, whatever the order of their keys. */
function same(one: unknown, other: unknown): boolean {
  if (typeof one !== "object" || typeof other !== "object" || one === null || other === null) {
    return one === other;
  }
  const left = Object.entries(one);
  const right = new Map(Object.entries(other));
  return (
    left.length === right.size &&
    left.every(([key, value]) => right.has(key) && same(value, right.get(key)))
  );
}
