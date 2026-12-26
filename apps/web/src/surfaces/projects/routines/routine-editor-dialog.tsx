import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  prioritySchema,
  routinePublishingSchema,
  WEEKDAY_NAMES,
  type Project,
  type Routine,
  type RoutineFields,
  type RoutineSchedule,
} from "@the-office/contracts";
import {
  Button,
  CheckboxList,
  Dialog,
  Field,
  Input,
  RadioList,
  SegmentedControl,
  Select,
  Switch,
  Textarea,
} from "@the-office/ui";
import { useState, type ReactNode } from "react";
import {
  addRoutine,
  changeRoutine,
  routineQueries,
  useRoutineChange,
} from "../../../api/routines.ts";
import { openingChoice, taskPipelineChoices } from "../../../shell/pipelines/pipeline-choices.ts";
import { PipelinePicker } from "../../../shell/pipelines/pipeline-picker.tsx";
import { useProjectPipelineChoices } from "../../../shell/pipelines/use-pipelines.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { useToast } from "../../../shell/toasts.tsx";
import { KindField } from "../../../shell/work/kind-field.tsx";
import { TagsInput } from "../../../shell/work/tags-input.tsx";
import { PRIORITY_NAMES } from "../../../shell/work/work-words.ts";
import {
  changedFieldsOf,
  EVERY_MONTHS_CHOICES,
  EVERY_WEEKS_CHOICES,
  losesConfirmation,
  MONTH_DAY_CHOICES,
  NEW_ROUTINE_DRAFT,
  routineDraftOf,
  routineFieldsOf,
  scheduleOf,
  type RoutineDraft,
} from "./routine-draft.ts";
import { CapSlider } from "./cap-slider.tsx";
import { capReadingsOf, dueWords, NO_ENGINE, uncappedEngines } from "./routine-words.ts";
import "./routine-editor.css";

const WEEKDAYS = ([1, 2, 3, 4, 5, 6, 7] as const).map((day) => ({
  day,
  value: String(day),
  label: <span title={WEEKDAY_NAMES[day]}>{WEEKDAY_NAMES[day].slice(0, 3)}</span>,
}));

const SCHEDULE_KINDS: readonly { value: RoutineSchedule["kind"]; label: string }[] = [
  { value: "days-of-the-week", label: "Days of the week" },
  { value: "day-of-the-month", label: "Day of the month" },
];

const CAP_PARTS = [
  { part: "fiveHour", label: "5-hour window" },
  { part: "sevenDay", label: "7-day window" },
  { part: "dailyCap", label: "Daily cap" },
] as const;

interface PartProps {
  readonly draft: RoutineDraft;
  readonly change: (fields: Partial<RoutineDraft>) => void;
}

/**
 * The Routine editor (spec: project-page.md, "The Routine editor"): a large window adding a Routine
 * or changing one, its parts under each other.
 */
export function RoutineEditorDialog({
  project,
  timeZone,
  routine,
  onSaved,
  onClose,
}: {
  readonly project: Project;
  /** The office's, which the schedule's time is in. */
  readonly timeZone: string;
  /** Undefined to add one. */
  readonly routine?: Routine | undefined;
  readonly onSaved: (saved: Routine) => void;
  readonly onClose: () => void;
}): ReactNode {
  const [opened] = useState(() => (routine ? routineDraftOf(routine) : NEW_ROUTINE_DRAFT));
  const [draft, setDraft] = useState(opened);
  const [problems, setProblems] = useState<readonly string[]>([]);
  const change = (fields: Partial<RoutineDraft>): void =>
    setDraft((current) => ({ ...current, ...fields }));
  const pipelines = useProjectPipelineChoices(project.id);
  const pipelineGroups = pipelines
    ? taskPipelineChoices(project, pipelines.officeWide, pipelines.projectPipelines, draft.kind)
    : [];
  const pipelineId = draft.pipelineId ?? openingChoice(pipelineGroups)?.id;
  const saving = useRoutineChange((fields: RoutineFields) =>
    routine
      ? changeRoutine(routine.id, changedFieldsOf(opened, fields))
      : addRoutine(project.id, fields),
  );
  const showToast = useToast();
  const save = (): void => {
    const read = routineFieldsOf(draft, pipelineId);
    if ("problems" in read) return setProblems(read.problems);
    setProblems([]);
    saving.mutate(read.fields, {
      onSuccess: (saved) => {
        showToast(`${saved.title} ${routine ? "saved" : "added"}.`);
        onSaved(saved);
      },
    });
  };
  const title = routine ? `Change ${routine.title}` : "Add a Routine";
  return (
    <Dialog
      size="large"
      keepsHeight
      title={title}
      unsavedChanges={draft !== opened}
      onClose={onClose}
      aboveBar={
        (problems.length > 0 || saving.error) && (
          <div className="routine-editor-refusal">
            {problems.length > 0 && (
              <ul className="environment-reasons" role="alert">
                {problems.map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
              </ul>
            )}
            {saving.error && <RefusalAlert title="The Routine wasn't saved" error={saving.error} />}
          </div>
        )
      }
      actions={
        <>
          <Button loading={saving.isPending} onClick={save}>
            {routine ? "Save" : "Add the Routine"}
          </Button>
          {routine && losesConfirmation(routine, draft) && (
            <span className="routine-note" role="status">
              It is switched off until you confirm it again.
            </span>
          )}
        </>
      }
    >
      <form
        className="routine-editor"
        aria-label={title}
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <Part
          name="What to do"
          note="Each run is a Task made from this. You confirm it once, and nobody plans its Tasks."
        >
          <WhatToDoFields draft={draft} change={change} />
          <PipelinePicker
            placeholder="Choose a Pipeline"
            value={pipelineId ?? ""}
            groups={pipelineGroups}
            onChange={(chosen) => change({ pipelineId: chosen })}
          />
        </Part>
        <Part name="When" note="Once a day at most. It keeps its hour, whoever looks.">
          <ScheduleFields draft={draft} change={change} timeZone={timeZone} />
          <NextDueTimes project={project} routine={routine} schedule={scheduleOf(draft)} />
        </Part>
        <Part
          name="Usage cap"
          note="Counts everyone's use of the engine. Past it, the Task is parked and goes on after the reset."
        >
          <UsageCapFields project={project} pipelineId={pipelineId} draft={draft} change={change} />
        </Part>
        <Part name="Before publishing" note="What happens when a run has changes to publish.">
          <RadioList
            label="Before publishing"
            name="routine-publishing"
            value={draft.publishing}
            options={[
              {
                value: "waits-for-you",
                label: (
                  <Choice
                    name="Wait for you"
                    line="You see the changes first. A run with nothing to publish doesn't ask."
                  />
                ),
              },
              {
                value: "on-its-own",
                label: (
                  <Choice
                    name="Publish on its own"
                    line="The Pipeline publishes them, with no wait of the Routine's."
                  />
                ),
              },
            ]}
            onChange={(chosen) => change({ publishing: routinePublishingSchema.parse(chosen) })}
          />
        </Part>
        <Part name="Questions during a run" note="Nobody watches a run as it goes.">
          <div className="routine-editor-switch" role="group" aria-label="Auto mode">
            <Switch checked={draft.autoMode} onChange={(on) => change({ autoMode: on })} />
            <Choice
              name="Auto mode"
              line="A person answers in your place; critical ones still reach you. Its work lands by merge."
            />
          </div>
        </Part>
      </form>
    </Dialog>
  );
}

/** One of the editor's parts: its heading on the left, its fields on the right. */
function Part({
  name,
  note,
  children,
}: {
  readonly name: string;
  readonly note: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <section className="routine-editor-part" aria-label={name}>
      <div className="routine-editor-heading">
        <h3>{name}</h3>
        <p className="routine-note">{note}</p>
      </div>
      <div className="routine-editor-fields">{children}</div>
    </section>
  );
}

function Choice({ name, line }: { readonly name: string; readonly line: string }): ReactNode {
  return (
    <span className="routine-editor-choice">
      <strong>{name}</strong>
      <span className="routine-note">{line}</span>
    </span>
  );
}

function WhatToDoFields({ draft, change }: PartProps): ReactNode {
  return (
    <>
      <Input
        label="Title"
        placeholder="Update the dependencies"
        value={draft.title}
        onChange={(event) => change({ title: event.target.value })}
        autoFocus
      />
      <Textarea
        label="Description"
        rows={3}
        value={draft.description}
        onChange={(event) => change({ description: event.target.value })}
      />
      <div className="routine-editor-row">
        <KindField value={draft.kind} onChange={(kind) => change({ kind })} />
        <Select
          label="Priority"
          options={prioritySchema.options.map((priority) => ({
            value: priority,
            label: PRIORITY_NAMES[priority],
          }))}
          value={draft.priority}
          onChange={(priority) => change({ priority: prioritySchema.parse(priority) })}
        />
      </div>
      <Textarea
        label="Plan"
        hint="How each run is done, in Markdown."
        rows={6}
        value={draft.plan}
        onChange={(event) => change({ plan: event.target.value })}
      />
      <Field
        label="Files to change"
        hint="Paths from the repository's root; a folder covers the files under it."
      >
        <div className="routine-editor-files">
          <TagsInput
            label="Files to change"
            addLabel="Add a path"
            tags={draft.filesToChange}
            suggestions={[]}
            kept={(path) => path.trim()}
            onChange={(filesToChange) => change({ filesToChange: [...filesToChange] })}
          />
        </div>
      </Field>
      <Textarea
        label="Definition of Done"
        hint="One statement per line. Write it so that a run that finds nothing meets it too."
        rows={4}
        value={draft.definitionOfDone}
        onChange={(event) => change({ definitionOfDone: event.target.value })}
      />
    </>
  );
}

function ScheduleFields({
  draft,
  change,
  timeZone,
}: PartProps & { readonly timeZone: string }): ReactNode {
  const { scheduleKind, weekly, monthly, time } = draft;
  return (
    <>
      <div role="group" aria-label="Schedule">
        <SegmentedControl
          options={[...SCHEDULE_KINDS]}
          value={scheduleKind}
          onChange={(chosen) => {
            const kind = SCHEDULE_KINDS.find(({ value }) => value === chosen);
            if (kind) change({ scheduleKind: kind.value });
          }}
        />
      </div>
      {scheduleKind === "days-of-the-week" && (
        <div className="routine-editor-weekdays">
          <CheckboxList
            label="Days of the week"
            options={WEEKDAYS}
            values={weekly.weekdays.map(String)}
            onChange={(values) =>
              change({
                weekly: {
                  ...weekly,
                  weekdays: WEEKDAYS.filter(({ value }) => values.includes(value)).map(
                    ({ day }) => day,
                  ),
                },
              })
            }
          />
        </div>
      )}
      <div className="routine-editor-row">
        {scheduleKind === "day-of-the-month" && (
          <ChoiceSelect
            label="Day"
            choices={MONTH_DAY_CHOICES}
            value={monthly.day}
            onChange={(day) => change({ monthly: { ...monthly, day } })}
          />
        )}
        {scheduleKind === "days-of-the-week" ? (
          <ChoiceSelect
            label="How often"
            choices={EVERY_WEEKS_CHOICES}
            value={weekly.everyWeeks}
            onChange={(everyWeeks) => change({ weekly: { ...weekly, everyWeeks } })}
          />
        ) : (
          <ChoiceSelect
            label="How often"
            choices={EVERY_MONTHS_CHOICES}
            value={monthly.everyMonths}
            onChange={(everyMonths) => change({ monthly: { ...monthly, everyMonths } })}
          />
        )}
        <Input
          label="Time"
          type="time"
          hint={`On the office's clock, ${timeZone}`}
          value={time}
          onChange={(event) => change({ time: event.target.value })}
        />
      </div>
    </>
  );
}

function ChoiceSelect<Value extends string | number>({
  label,
  choices,
  value,
  onChange,
}: {
  readonly label: string;
  readonly choices: readonly { readonly value: Value; readonly label: string }[];
  readonly value: Value;
  readonly onChange: (value: Value) => void;
}): ReactNode {
  return (
    <Select
      label={label}
      options={choices.map((choice) => ({ value: String(choice.value), label: choice.label }))}
      value={String(value)}
      onChange={(picked) => {
        const chosen = choices.find((choice) => String(choice.value) === picked);
        if (chosen) onChange(chosen.value);
      }}
    />
  );
}

/** The next three due times of the schedule as it is chosen, in the reader's time zone. */
function NextDueTimes({
  project,
  routine,
  schedule,
}: {
  readonly project: Project;
  readonly routine: Routine | undefined;
  readonly schedule: RoutineSchedule | undefined;
}): ReactNode {
  return (
    <div className="routine-editor-due" role="group" aria-label="Next due">
      <span className="routine-note">Next due</span>
      {schedule ? (
        <DueTimesOf projectId={project.id} routineId={routine?.id} schedule={schedule} />
      ) : (
        <p className="routine-text">Choose a day and a time.</p>
      )}
    </div>
  );
}

function DueTimesOf({
  projectId,
  routineId,
  schedule,
}: {
  readonly projectId: string;
  readonly routineId: string | undefined;
  readonly schedule: RoutineSchedule;
}): ReactNode {
  const { data, error } = useQuery(routineQueries.dueTimes(projectId, schedule, routineId));
  if (error) return <RefusalAlert title="The due times can't be read" error={error} />;
  return (
    <ol>
      {data?.dueTimes.map((due) => (
        <li key={due}>{dueWords(due)}</li>
      ))}
    </ol>
  );
}

/** A slider for each measure the engines of the Pipeline's Stages have. */
function UsageCapFields({
  project,
  pipelineId,
  draft: { usageCap },
  change,
}: PartProps & {
  readonly project: Project;
  readonly pipelineId: string | undefined;
}): ReactNode {
  const { data, error } = useQuery({
    ...routineQueries.engines(project.id, pipelineId ?? ""),
    enabled: pipelineId !== undefined,
  });
  if (pipelineId === undefined) return <p className="routine-text">Choose a Pipeline first.</p>;
  if (error) return <RefusalAlert title="Its engines can't be read" error={error} />;
  if (!data) return null;
  if (data.engines.length === 0) {
    return <p className="routine-text">{NO_ENGINE}</p>;
  }
  const readings = capReadingsOf(data.engines, usageCap);
  return (
    <>
      {CAP_PARTS.map(({ part, label }) => {
        const measured = readings.filter((reading) => reading.part === part);
        return (
          measured.length > 0 && (
            <CapSlider
              key={part}
              label={label}
              cap={usageCap[part]}
              readings={measured}
              onChange={(cap) => change({ usageCap: { ...usageCap, [part]: cap } })}
            />
          )
        );
      })}
      {uncappedEngines(data.engines).map((name) => (
        <p key={name} className="routine-text">
          {name} has no usage windows and no Daily cap, so nothing would cap this Routine.{" "}
          <Link to="/settings/office-limits">Settings › Office limits</Link>
        </p>
      ))}
    </>
  );
}
