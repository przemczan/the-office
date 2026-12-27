import {
  SHELF_TOOL_SCHEDULE_EVERY_MINUTES,
  WEEKDAY_NAMES,
  type ShelfToolSchedule,
} from "@the-office/contracts";
import { Button, Icon, Input, SegmentedControl, Select, TextButton } from "@the-office/ui";
import { useEffect, useState, type ReactNode } from "react";
import {
  EVERY_DAY,
  everyWords,
  hasTimesTooClose,
  isSameSchedule,
  scheduleProblem,
  scheduleWords,
  TOO_CLOSE,
  type TimesOfDay,
} from "./schedule-words.ts";

const KINDS: readonly { value: ShelfToolSchedule["kind"]; label: string }[] = [
  { value: "times-of-day", label: "At times of day" },
  { value: "every", label: "Every so often" },
];
const EVERY_OPTIONS = SHELF_TOOL_SCHEDULE_EVERY_MINUTES.map((minutes) => {
  const words = everyWords(minutes);
  return { value: String(minutes), label: words.charAt(0).toUpperCase() + words.slice(1) };
});
/** What each form starts at, when the schedule is of the other. */
const FIRST_OF_KIND: Readonly<Record<ShelfToolSchedule["kind"], ShelfToolSchedule>> = {
  "times-of-day": { kind: "times-of-day", times: ["06:00"], weekdays: [...EVERY_DAY] },
  every: { kind: "every", minutes: 60 },
};

/** The times a tool runs at, changed in place on its Access tab and in a version's review. */
export function ScheduleEditor({
  value,
  onChange,
  onTimeTyped,
  timeZone,
  next,
  suggestion,
  children,
}: {
  readonly value: ShelfToolSchedule;
  readonly onChange: (value: ShelfToolSchedule) => void;
  /** Told whether a time stands typed and not added; stays the same function. */
  readonly onTimeTyped: (typed: boolean) => void;
  /** The office's clock; undefined until it is read. */
  readonly timeZone: string | undefined;
  /** When it is next due, in words. */
  readonly next?: string | undefined;
  /** What a version suggests, offered while the times are others. */
  readonly suggestion: {
    readonly version: number;
    readonly times: ShelfToolSchedule;
    readonly onUse: () => void;
  };
  readonly children?: ReactNode;
}): ReactNode {
  // The form left keeps its times, for a user who only looked at the other.
  const [left, setLeft] = useState(FIRST_OF_KIND);
  const problem = scheduleProblem(value);
  return (
    <div className="tool-schedule" role="group" aria-label="Its schedule">
      <div className="tool-access-setting" role="group" aria-label="When">
        <SegmentedControl
          options={[...KINDS]}
          value={value.kind}
          onChange={(chosen) => {
            const kind = KINDS.find((each) => each.value === chosen)?.value;
            if (kind === undefined || kind === value.kind) return;
            setLeft({ ...left, [value.kind]: value });
            onChange(left[kind]);
          }}
        />
      </div>
      {value.kind === "times-of-day" ? (
        <TimesOfDayFields value={value} onChange={onChange} onTimeTyped={onTimeTyped} />
      ) : (
        <div className="tool-schedule-every">
          <Select
            label="How often"
            hint="Counted from midnight"
            options={EVERY_OPTIONS}
            value={String(value.minutes)}
            onChange={(minutes) => onChange({ kind: "every", minutes: Number(minutes) })}
          />
        </div>
      )}
      {problem !== undefined && (
        <p className="tool-schedule-problem" role="alert">
          {problem}
        </p>
      )}
      <p>
        On the office's clock{timeZone !== undefined && `, ${timeZone}`}.
        {next !== undefined && ` Next: ${next}.`}
      </p>
      {!isSameSchedule(value, suggestion.times) && (
        <p>
          Version {suggestion.version} suggests {scheduleWords(suggestion.times)}.{" "}
          <TextButton onClick={suggestion.onUse}>Use these times</TextButton>
        </p>
      )}
      {children}
    </div>
  );
}

function TimesOfDayFields({
  value,
  onChange,
  onTimeTyped,
}: {
  readonly value: TimesOfDay;
  readonly onChange: (value: TimesOfDay) => void;
  readonly onTimeTyped: (typed: boolean) => void;
}): ReactNode {
  const [adding, setAdding] = useState(false);
  const { times, weekdays } = value;
  return (
    <>
      <div className="tool-schedule-chips">
        {times.map((time) => (
          <span key={time} className="tool-schedule-time">
            {time}
            <button
              type="button"
              aria-label={`Remove ${time}`}
              title={`Remove ${time}`}
              onClick={() => onChange({ ...value, times: times.filter((each) => each !== time) })}
            >
              <Icon name="x" size={12} />
            </button>
          </span>
        ))}
        {adding ? (
          <NewTime
            value={value}
            onAdd={(time) => {
              onChange({ ...value, times: [...times, time].toSorted() });
              setAdding(false);
            }}
            onTyped={onTimeTyped}
          />
        ) : (
          <Button
            size="sm"
            variant="ghost"
            iconLeft={<Icon name="plus" size={14} />}
            onClick={() => setAdding(true)}
          >
            Add a time
          </Button>
        )}
      </div>
      <div className="tool-schedule-chips" role="group" aria-label="Days of the week">
        {EVERY_DAY.map((day) => {
          const chosen = weekdays.includes(day);
          return (
            <button
              key={day}
              type="button"
              className="tool-schedule-day"
              aria-label={WEEKDAY_NAMES[day]}
              aria-pressed={chosen}
              onClick={() =>
                onChange({
                  ...value,
                  weekdays: EVERY_DAY.filter((each) =>
                    each === day ? !chosen : weekdays.includes(each),
                  ),
                })
              }
            >
              {WEEKDAY_NAMES[day].slice(0, 3)}
            </button>
          );
        })}
      </div>
    </>
  );
}

/** The field of a time to add, which refuses one too close to another. */
function NewTime({
  value,
  onAdd,
  onTyped,
}: {
  readonly value: TimesOfDay;
  readonly onAdd: (time: string) => void;
  readonly onTyped: (typed: boolean) => void;
}): ReactNode {
  const [time, setTime] = useState("");
  const [refused, setRefused] = useState(false);
  const typed = time !== "";
  useEffect(() => {
    onTyped(typed);
    return () => onTyped(false);
  }, [typed, onTyped]);
  return (
    <form
      className="tool-schedule-new"
      onSubmit={(event) => {
        event.preventDefault();
        if (!typed) return;
        if (hasTimesTooClose({ ...value, times: [...value.times, time] })) setRefused(true);
        else onAdd(time);
      }}
    >
      <Input
        type="time"
        size="sm"
        aria-label="Time"
        autoFocus
        value={time}
        aria-invalid={refused}
        onChange={(event) => {
          setTime(event.target.value);
          setRefused(false);
        }}
      />
      <Button type="submit" size="sm" variant="secondary" disabled={!typed}>
        Add
      </Button>
      {/* Not the field's own error, which would make it anew, and so empty, under the user's typing. */}
      {refused && (
        <p className="tool-schedule-problem" role="alert">
          {TOO_CLOSE}
        </p>
      )}
    </form>
  );
}
