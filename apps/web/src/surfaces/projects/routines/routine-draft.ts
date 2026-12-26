import {
  ROUTINE_EVERY_MONTHS,
  ROUTINE_EVERY_WEEKS,
  type Routine,
  type RoutineFields,
  type RoutineSchedule,
} from "@the-office/contracts";
import { statementsOf } from "../../../shell/work/work-words.ts";

type WeeklySchedule = Extract<RoutineSchedule, { kind: "days-of-the-week" }>;
type MonthlySchedule = Extract<RoutineSchedule, { kind: "day-of-the-month" }>;

/** A Routine as the editor holds it: both forms of its schedule, so going back to one finds it as it was. */
export interface RoutineDraft extends Omit<
  RoutineFields,
  "definitionOfDone" | "pipelineId" | "schedule"
> {
  /** One statement a line. */
  readonly definitionOfDone: string;
  /** Undefined until one is chosen: the default for its Kind. */
  readonly pipelineId: string | undefined;
  readonly scheduleKind: RoutineSchedule["kind"];
  readonly weekly: Omit<WeeklySchedule, "kind" | "time">;
  readonly monthly: Omit<MonthlySchedule, "kind" | "time">;
  /** "06:00"; empty while the field is. */
  readonly time: string;
}

/** A new Routine until it is written (spec 2.20, "A new Routine"). */
export const NEW_ROUTINE_DRAFT: RoutineDraft = {
  title: "",
  description: "",
  kind: "chore",
  priority: "normal",
  plan: "",
  filesToChange: [],
  definitionOfDone: "",
  pipelineId: undefined,
  scheduleKind: "days-of-the-week",
  weekly: { weekdays: [1], everyWeeks: 1 },
  monthly: { day: 1, everyMonths: 1 },
  time: "06:00",
  usageCap: { fiveHour: 50, sevenDay: 80, dailyCap: 50 },
  publishing: "waits-for-you",
  autoMode: true,
};

export function routineDraftOf(routine: Routine): RoutineDraft {
  const { schedule } = routine;
  return {
    title: routine.title,
    description: routine.description,
    kind: routine.kind,
    priority: routine.priority,
    plan: routine.plan,
    filesToChange: routine.filesToChange,
    definitionOfDone: routine.definitionOfDone.join("\n"),
    pipelineId: routine.pipelineId,
    scheduleKind: schedule.kind,
    weekly:
      schedule.kind === "days-of-the-week"
        ? { weekdays: schedule.weekdays, everyWeeks: schedule.everyWeeks }
        : NEW_ROUTINE_DRAFT.weekly,
    monthly:
      schedule.kind === "day-of-the-month"
        ? { day: schedule.day, everyMonths: schedule.everyMonths }
        : NEW_ROUTINE_DRAFT.monthly,
    time: schedule.time,
    usageCap: routine.usageCap,
    publishing: routine.publishing,
    autoMode: routine.autoMode,
  };
}

/** The draft's schedule, or undefined while it has no day or no time. */
export function scheduleOf({
  scheduleKind,
  weekly,
  monthly,
  time,
}: RoutineDraft): RoutineSchedule | undefined {
  if (time === "") return undefined;
  if (scheduleKind === "day-of-the-month") return { kind: scheduleKind, ...monthly, time };
  return weekly.weekdays.length === 0 ? undefined : { kind: scheduleKind, ...weekly, time };
}

/** What the draft saves, or what it needs first; the service refuses the rest in its own words. */
export function routineFieldsOf(
  draft: RoutineDraft,
  pipelineId: string | undefined,
): { readonly fields: RoutineFields } | { readonly problems: readonly string[] } {
  const schedule = scheduleOf(draft);
  if (pipelineId === undefined || schedule === undefined) {
    const noDay = draft.scheduleKind === "days-of-the-week" && draft.weekly.weekdays.length === 0;
    return {
      problems: [
        ...(pipelineId === undefined ? ["Choose a Pipeline."] : []),
        ...(noDay ? ["Choose at least one day of the week."] : []),
        ...(draft.time === "" ? ["Set the time of day."] : []),
      ],
    };
  }
  return {
    fields: {
      title: draft.title,
      description: draft.description,
      kind: draft.kind,
      priority: draft.priority,
      plan: draft.plan,
      filesToChange: draft.filesToChange,
      definitionOfDone: statementsOf(draft.definitionOfDone),
      pipelineId,
      schedule,
      usageCap: draft.usageCap,
      publishing: draft.publishing,
      autoMode: draft.autoMode,
    },
  };
}

/**
 * The fields that differ from the draft as it was opened, each whole, so saving keeps what somebody
 * else changed of the others meanwhile.
 */
export function changedFieldsOf(
  opened: RoutineDraft,
  fields: RoutineFields,
): Partial<RoutineFields> {
  const before = routineFieldsOf(opened, opened.pipelineId);
  if ("problems" in before) return fields;
  const saved: Readonly<Record<string, unknown>> = before.fields;
  // Both are made by `routineFieldsOf`, so equal values read as equal texts.
  return Object.fromEntries(
    Object.entries(fields).filter(
      ([name, value]) => JSON.stringify(value) !== JSON.stringify(saved[name]),
    ),
  );
}

/** Whether saving the draft leaves a confirmed Routine Not confirmed and Off (spec 2.20, "Confirming"). */
export function losesConfirmation(routine: Routine, draft: RoutineDraft): boolean {
  if (routine.confirmed === null) return false;
  return (
    draft.plan.trim() !== routine.plan ||
    draft.pipelineId !== routine.pipelineId ||
    !sameTexts(draft.filesToChange, routine.filesToChange) ||
    !sameTexts(statementsOf(draft.definitionOfDone), routine.definitionOfDone)
  );
}

function sameTexts(some: readonly string[], others: readonly string[]): boolean {
  return some.length === others.length && some.every((text, index) => text === others[index]);
}

const DAYS_OF_THE_MONTH = 31;

/** Each choice of a select, whose values are texts, with what it stands for. */
interface Choice<Value> {
  readonly value: Value;
  readonly label: string;
}

export const MONTH_DAY_CHOICES: readonly Choice<MonthlySchedule["day"]>[] = [
  ...Array.from({ length: DAYS_OF_THE_MONTH }, (_, index) => ({
    value: index + 1,
    label: `Day ${index + 1}`,
  })),
  { value: "last", label: "Last day" },
];

export const EVERY_WEEKS_CHOICES: readonly Choice<WeeklySchedule["everyWeeks"]>[] =
  ROUTINE_EVERY_WEEKS.map((weeks) => ({
    value: weeks,
    label: weeks === 1 ? "Every week" : `Every ${weeks} weeks`,
  }));

export const EVERY_MONTHS_CHOICES: readonly Choice<MonthlySchedule["everyMonths"]>[] =
  ROUTINE_EVERY_MONTHS.map((months) => ({
    value: months,
    label: months === 1 ? "Every month" : `Every ${months} months`,
  }));
