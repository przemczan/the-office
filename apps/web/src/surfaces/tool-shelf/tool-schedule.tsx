import { useQuery } from "@tanstack/react-query";
import type {
  ShelfTool,
  ShelfToolSchedule,
  ShelfToolScheduleState,
  ShelfToolVersion,
} from "@the-office/contracts";
import { Button } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { engineSettingsQuery } from "../../api/engine.ts";
import { setShelfToolSchedule } from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { ScheduleEditor } from "./schedule-editor.tsx";
import { dueWords, isSameSchedule, scheduleProblem, TIME_NOT_ADDED } from "./schedule-words.ts";
import { useToolChange } from "./use-tool-change.ts";

/** The times on the Access tab, saved together, as they take several presses to set. */
export function ToolSchedule({
  toolId,
  version,
  schedule: { times, suggested, nextDueAt, timeZone },
}: {
  readonly toolId: string;
  /** The version in use, whose suggestion it is. */
  readonly version: number;
  readonly schedule: ShelfToolScheduleState;
}): ReactNode {
  const [draft, setDraft] = useState<ShelfToolSchedule>();
  const [timeTyped, setTimeTyped] = useState(false);
  const saving = useToolChange(toolId, (schedule: ShelfToolSchedule) =>
    setShelfToolSchedule(toolId, { schedule }),
  );
  const shown = draft ?? times;
  const changed = !isSameSchedule(shown, times);
  const problem = scheduleProblem(shown) ?? (timeTyped ? TIME_NOT_ADDED : undefined);
  const save = (schedule: ShelfToolSchedule): void => {
    if (saving.isPending) return;
    setDraft(schedule);
    saving.mutate(schedule, { onSuccess: () => setDraft(undefined) });
  };
  return (
    <ScheduleEditor
      value={shown}
      onChange={(schedule) => {
        if (!saving.isPending) setDraft(schedule);
      }}
      onTimeTyped={setTimeTyped}
      timeZone={timeZone}
      // The saved times', so not while others are shown.
      next={changed || nextDueAt === null ? undefined : dueWords(nextDueAt)}
      suggestion={{ version, times: suggested, onUse: () => save(suggested) }}
    >
      {saving.error && <RefusalAlert title="Its times weren't changed" error={saving.error} />}
      {changed && (
        <div>
          <Button
            size="sm"
            variant="primary"
            loading={saving.isPending}
            disabled={problem !== undefined}
            title={problem}
            onClick={() => save(shown)}
          >
            Save
          </Button>
        </div>
      )}
    </ScheduleEditor>
  );
}

/** The times in a version's review, given with the rest of what the user sets there. */
export function ReviewedSchedule({
  tool,
  version: { number, suggestedSchedule },
  value,
  onChange,
  onTimeTyped,
}: {
  readonly tool: ShelfTool;
  readonly version: ShelfToolVersion;
  readonly value: ShelfToolSchedule;
  readonly onChange: (value: ShelfToolSchedule) => void;
  readonly onTimeTyped: (typed: boolean) => void;
}): ReactNode {
  // A tool names the office's clock only once a version of its own schedule is in use.
  const engines = useQuery({ ...engineSettingsQuery(), enabled: tool.schedule === null });
  const suggested = suggestedSchedule ?? value;
  return (
    <ScheduleEditor
      value={value}
      onChange={onChange}
      onTimeTyped={onTimeTyped}
      timeZone={tool.schedule?.timeZone ?? engines.data?.timeZone}
      suggestion={{ version: number, times: suggested, onUse: () => onChange(suggested) }}
    />
  );
}
