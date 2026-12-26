import { Link } from "@tanstack/react-router";
import type { Routine, RoutineProblem, RoutineRunResult } from "@the-office/contracts";
import { Badge, PlainMark, Switch, Tooltip } from "@the-office/ui";
import type { ReactNode } from "react";
import { NOT_RUN_YET, RUN_RESULT_WORDS } from "./routine-run-words.ts";

/** Its On and Off switch, held off with why while it can't be switched on. */
export function RoutineSwitch({
  routine,
  switching,
  onSwitch,
}: {
  readonly routine: Routine;
  readonly switching: boolean;
  readonly onSwitch: (on: boolean) => void;
}): ReactNode {
  const { title, on, switchOnProblems } = routine;
  const held = !on && switchOnProblems.length > 0;
  const control = (
    <span role="group" aria-label={title} className="routine-switch">
      <Switch checked={on} disabled={held || switching} onChange={onSwitch} />
    </span>
  );
  return held ? (
    <Tooltip content={reasonsOf(switchOnProblems)} focusable>
      {control}
    </Tooltip>
  ) : (
    control
  );
}

/** Can't run or Not confirmed, with why on hover, focus or a press; nothing for a Routine that is neither. */
export function RoutineStandingBadge({ routine }: { readonly routine: Routine }): ReactNode {
  if (routine.cannotRun.length > 0) {
    return (
      <PlainMark words={`Can't run: ${reasonsOf(routine.cannotRun)}`}>
        <Badge tone="danger" size="sm">
          Can't run
        </Badge>
      </PlainMark>
    );
  }
  if (routine.confirmed) return null;
  return (
    <PlainMark words={`Not confirmed: ${reasonsOf(routine.switchOnProblems)}`}>
      <Badge tone="warning" size="sm">
        Not confirmed
      </Badge>
    </PlainMark>
  );
}

/** What came of its last run, or that it has none yet. */
export function LastResultBadge({
  routine: { lastRun },
}: {
  readonly routine: Pick<Routine, "lastRun">;
}): ReactNode {
  return lastRun ? (
    <RunResultBadge result={lastRun.result} />
  ) : (
    <Badge size="sm">{NOT_RUN_YET}</Badge>
  );
}

export function RunResultBadge({ result }: { readonly result: RoutineRunResult }): ReactNode {
  const { label, tone } = RUN_RESULT_WORDS[result.kind];
  return (
    <Badge tone={tone} size="sm">
      {label}
    </Badge>
  );
}

function reasonsOf(problems: readonly RoutineProblem[]): string {
  return problems.map(({ reason }) => reason).join(" ");
}

/** Each reason, with a link to where it is settled when that is another page. */
export function RoutineProblems({
  routine,
  problems,
}: {
  readonly routine: Routine;
  readonly problems: readonly RoutineProblem[];
}): ReactNode {
  return (
    <ul className="refusal-reasons">
      {problems.map(({ reason, settledIn }) => (
        <li key={reason}>
          {reason} <SettledInLink routine={routine} settledIn={settledIn} />
        </li>
      ))}
    </ul>
  );
}

function SettledInLink({
  routine: { projectId },
  settledIn,
}: {
  readonly routine: Routine;
  readonly settledIn: RoutineProblem["settledIn"];
}): ReactNode {
  switch (settledIn) {
    case "routine":
      return null;
    case "project-commands":
      return (
        <Link to="/projects/$projectId/commands" params={{ projectId }}>
          Commands
        </Link>
      );
    case "pipeline":
      return (
        <Link to="/projects/$projectId/pipelines" params={{ projectId }}>
          Pipelines
        </Link>
      );
    case "office-limits":
      return <Link to="/settings/office-limits">Settings › Office limits</Link>;
    case "people":
      return <Link to="/people">People</Link>;
  }
}
