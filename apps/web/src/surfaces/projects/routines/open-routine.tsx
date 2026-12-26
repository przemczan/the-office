import { Link } from "@tanstack/react-router";
import { routineScheduleWords, type Project, type Routine } from "@the-office/contracts";
import { Alert, Button, Card, FoldButton, Icon, IconButton } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { confirmRoutine, useRoutineChange } from "../../../api/routines.ts";
import { CardTitle } from "../../../shell/card-parts.tsx";
import { MarkdownText } from "../../../shell/markdown-text.tsx";
import { useProjectPipelineChoices } from "../../../shell/pipelines/use-pipelines.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { useToast } from "../../../shell/toasts.tsx";
import { capReadingsOf, type CapReading } from "../../../shell/usage-cap/cap-readings.ts";
import { useUserName } from "../../../shell/use-user-name.ts";
import { RoutineProblems, RoutineSwitch } from "./routine-parts.tsx";
import { OpenTaskLine, RoutineRuns, RunNow } from "./routine-runs.tsx";
import {
  AUTO_MODE_ON_NOTE,
  capStandingWords,
  dueWords,
  lacksWhatConfirmCovers,
  NO_ENGINE,
  PUBLISHING_WORDS,
  READ_THEN_CONFIRM,
  weekdayMomentWords,
} from "./routine-words.ts";

/** An open Routine (spec: project-page.md, "An open Routine"): what holds it, its facts, its runs and what its Tasks are made from. */
export function OpenRoutine({
  project,
  routine,
  timeZone,
  switching,
  onSwitch,
  onChange,
  onRemove,
}: {
  readonly project: Project;
  readonly routine: Routine;
  /** The office's, which the schedule's time is in. */
  readonly timeZone: string;
  readonly switching: boolean;
  readonly onSwitch: (on: boolean) => void;
  readonly onChange: () => void;
  readonly onRemove: () => void;
}): ReactNode {
  return (
    <>
      <RoutineAlert routine={routine} />
      <Card
        title={routine.title}
        subtitle={<NextDue routine={routine} />}
        actions={
          <span className="routine-tools">
            {routine.on ? "On" : "Off"}
            <RoutineSwitch routine={routine} switching={switching} onSwitch={onSwitch} />
            <RunNow routine={routine} />
            <IconButton
              icon={<Icon name="pencil" size={14} />}
              label={`Change ${routine.title}`}
              size="sm"
              onClick={onChange}
            />
            <IconButton
              icon={<Icon name="trash-2" size={14} />}
              label={`Remove ${routine.title}`}
              size="sm"
              onClick={onRemove}
            />
          </span>
        }
      >
        {routine.openRun && <OpenTaskLine run={routine.openRun} />}
        <RoutineFacts project={project} routine={routine} timeZone={timeZone} />
      </Card>
      <RoutineRuns routine={routine} />
      <MadeFrom routine={routine} />
    </>
  );
}

function NextDue({ routine }: { readonly routine: Routine }): ReactNode {
  const [next] = routine.nextDue;
  if (next === undefined) return "Off";
  return (
    <>
      Next due <strong>{dueWords(next)}</strong>
    </>
  );
}

/** One alert at most: why it can't run, before that it isn't confirmed, with Confirm. */
function RoutineAlert({ routine }: { readonly routine: Routine }): ReactNode {
  // Held outside the alert, which goes once the Routine is read again as confirmed: that can be
  // before the change ends, and the toast would be lost with it.
  const showToast = useToast();
  const confirming = useRoutineChange((switchOn: boolean) =>
    confirmRoutine(routine.id, {
      confirmablePartsSavedAt: routine.confirmablePartsSavedAt,
      switchOn,
    }),
  );
  const confirm = (switchOn: boolean): void =>
    confirming.mutate(switchOn, {
      onSuccess: () =>
        showToast(`${routine.title} ${switchOn ? "confirmed and switched on" : "confirmed"}.`),
    });
  if (routine.cannotRun.length > 0) {
    return (
      <Alert tone="danger" title="Can't run">
        <RoutineProblems routine={routine} problems={routine.cannotRun} />
      </Alert>
    );
  }
  if (routine.confirmed) return null;
  return (
    <>
      <Alert tone="warning" title="Not confirmed">
        {lacksWhatConfirmCovers(routine) ? (
          <RoutineProblems routine={routine} problems={routine.switchOnProblems} />
        ) : (
          <>
            {READ_THEN_CONFIRM}
            <div className="routine-confirm">
              <Button
                iconLeft={<Icon name="check" size={14} />}
                loading={confirming.isPending && confirming.variables}
                disabled={confirming.isPending}
                onClick={() => confirm(true)}
              >
                Confirm and switch on
              </Button>
              <Button
                variant="secondary"
                loading={confirming.isPending && !confirming.variables}
                disabled={confirming.isPending}
                onClick={() => confirm(false)}
              >
                Confirm
              </Button>
            </div>
          </>
        )}
      </Alert>
      {confirming.error && (
        <RefusalAlert title="The Routine wasn't confirmed" error={confirming.error} />
      )}
    </>
  );
}

function RoutineFacts({
  project,
  routine,
  timeZone,
}: {
  readonly project: Project;
  readonly routine: Routine;
  readonly timeZone: string;
}): ReactNode {
  const readings = capReadingsOf(routine.engines, routine.usageCap);
  return (
    <dl className="routine-facts">
      <dt>Schedule</dt>
      <dd>
        {routineScheduleWords(routine.schedule)}
        <span className="routine-note">On the office's clock, {timeZone}</span>
      </dd>
      <dt>Usage cap</dt>
      <dd>
        {readings.length === 0
          ? routine.engines.length === 0
            ? NO_ENGINE
            : "Nothing caps it"
          : readings.map((reading) => <CapMeter key={reading.label} reading={reading} />)}
      </dd>
      <dt>Before publishing</dt>
      <dd>{PUBLISHING_WORDS[routine.publishing]}</dd>
      <dt>Auto mode</dt>
      <dd>
        {routine.autoMode ? "On" : "Off"}
        {routine.autoMode && <span className="routine-note">{AUTO_MODE_ON_NOTE}</span>}
      </dd>
      <dt>Pipeline</dt>
      <dd>
        <PipelineLink project={project} routine={routine} />
      </dd>
    </dl>
  );
}

/** An engine's use now as a bar, the Routine's cap marked on it. */
function CapMeter({ reading }: { readonly reading: CapReading }): ReactNode {
  const { label, used, cap } = reading;
  const past = used !== null && used >= cap;
  return (
    <div className="routine-cap">
      <div className="routine-cap-words">
        <span>{label}</span>
        <span>
          {used !== null && (
            <>
              <strong>{Math.round(used)}%</strong> used,{" "}
            </>
          )}
          cap {cap}%
        </span>
      </div>
      <div className="routine-cap-bar" aria-hidden="true">
        <span
          className={past ? "routine-cap-used past" : "routine-cap-used"}
          style={{ width: `${Math.min(used ?? 0, 100)}%` }}
        />
        <span className="routine-cap-mark" style={{ left: `${cap}%` }} />
      </div>
      <span className="routine-note">{capStandingWords(reading)}</span>
    </div>
  );
}

/** Its Pipeline, linked to where it is changed: the Project's Pipelines or Settings. */
function PipelineLink({
  project,
  routine: { pipelineId, pipelineName },
}: {
  readonly project: Project;
  readonly routine: Routine;
}): ReactNode {
  const choices = useProjectPipelineChoices(project.id);
  if (pipelineName === null) return "Its Pipeline is gone";
  if (choices?.projectPipelines.some(({ id }) => id === pipelineId)) {
    return (
      <Link
        to="/projects/$projectId/pipelines/$projectPipelineId"
        params={{ projectId: project.id, projectPipelineId: pipelineId }}
      >
        {pipelineName}
      </Link>
    );
  }
  if (choices?.officeWide.some(({ id }) => id === pipelineId)) {
    return (
      <Link to="/settings/pipelines/$pipelineId" params={{ pipelineId }}>
        {pipelineName}
      </Link>
    );
  }
  return pipelineName;
}

/** The Description, the Plan and the Definition of Done, folded once they are confirmed. */
function MadeFrom({ routine }: { readonly routine: Routine }): ReactNode {
  const { description, plan, filesToChange, definitionOfDone, confirmed } = routine;
  const [chosen, setChosen] = useState<boolean>();
  const nameOf = useUserName();
  const unfolded = chosen ?? confirmed === null;
  return (
    <Card
      title={<CardTitle icon="file">What its Tasks are made from</CardTitle>}
      actions={
        <FoldButton unfolded={unfolded} onClick={() => setChosen(!unfolded)}>
          {unfolded ? "Hide" : "Show"}
        </FoldButton>
      }
    >
      <div className="routine-made-from">
        {unfolded && (
          <>
            <section>
              <h4>Description</h4>
              {description === "" ? (
                <p className="routine-text">No Description.</p>
              ) : (
                <MarkdownText text={description} />
              )}
            </section>
            <section>
              <h4>Plan</h4>
              {plan === "" ? (
                <p className="routine-text">No Plan yet.</p>
              ) : (
                <MarkdownText text={plan} />
              )}
              {filesToChange.length > 0 && (
                <p className="routine-text">
                  Files to change:{" "}
                  {filesToChange.map((path, index) => (
                    <span key={path}>
                      {index > 0 && ", "}
                      <code>{path}</code>
                    </span>
                  ))}
                </p>
              )}
            </section>
            <section>
              <h4>Definition of Done</h4>
              {definitionOfDone.length === 0 ? (
                <p className="routine-text">No Definition of Done yet.</p>
              ) : (
                <ul>
                  {definitionOfDone.map((statement) => (
                    <li key={statement}>
                      <MarkdownText text={statement} inline />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
        {confirmed && (
          <p className="routine-note">
            Confirmed by {nameOf(confirmed.by, "you")} · {weekdayMomentWords(confirmed.at)}
          </p>
        )}
      </div>
    </Card>
  );
}
