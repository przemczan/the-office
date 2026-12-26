import { useQuery } from "@tanstack/react-query";
import type { Experiment, ExperimentFinalCheck, Project } from "@the-office/contracts";
import { Alert, Button, Card, DescriptionList, Icon, usePhone } from "@the-office/ui";
import type { ReactNode } from "react";
import { experimentQueries } from "../../api/experiments.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import {
  BETTER_NAMES,
  budgetWords,
  checkWords,
  commandName,
  ONLY_USERS_SEE,
  runsWords,
} from "./experiment-words.ts";

const NONE = "None";

/** The Set-up tab: every part of the set-up in words, a Draft's with Change, fixed once it has started. */
export function ExperimentSetupFacts({
  experiment,
  project,
  onChange,
}: {
  readonly experiment: Experiment;
  readonly project: Project | undefined;
  readonly onChange: () => void;
}): ReactNode {
  const phone = usePhone();
  const { scoreCommand, usageCap, endAfterNothingBetter } = experiment;
  const draft = experiment.state === "draft";
  return (
    <div className="experiment-facts">
      <Card
        title="Set-up"
        subtitle={draft ? undefined : "Fixed since it started."}
        actions={
          draft && (
            <Button size="sm" variant="secondary" onClick={onChange}>
              Change
            </Button>
          )
        }
      >
        <DescriptionList
          layout={phone ? "stacked" : "inline"}
          items={[
            { label: "Goal", value: experiment.goal || NONE },
            {
              label: "Score command",
              value: scoreCommand === null ? NONE : commandName(project, scoreCommand),
            },
            {
              label: "Runs before it",
              value: lines(experiment.commandsBefore.map((key) => commandName(project, key))),
            },
            {
              label: "The score",
              value: `The number after “${experiment.scoreLabel}”. ${BETTER_NAMES[experiment.better]} is better.`,
            },
            {
              label: "Runs",
              value: runsWords(experiment.runsPerTry, experiment.timeLimitMinutes),
            },
            { label: "Smallest improvement", value: `${experiment.smallestImprovement}%` },
            {
              label: "Checks",
              value: lines(experiment.checks.map((check) => checkWords(check, project))),
            },
            { label: "Files that may change", value: lines(experiment.filesThatMayChange, true) },
            { label: "Never these", value: lines(experiment.lockedFiles, true) },
            { label: "Budget", value: budgetWords(experiment) },
            {
              label: "Also ends",
              value:
                endAfterNothingBetter === null
                  ? "Never for finding nothing better"
                  : `After ${endAfterNothingBetter} tries in a row with nothing better`,
            },
            { label: "Person", value: experiment.personName ?? "Nobody" },
            {
              label: "Engine",
              value: `${experiment.engine?.name ?? NONE}${experiment.engineId === null ? ", as in the Project" : ""}`,
            },
            {
              label: "Usage cap",
              value: `${usageCap.fiveHour}% of the 5-hour window and ${usageCap.sevenDay}% of the 7-day window, or ${usageCap.dailyCap}% of a Daily cap`,
            },
          ]}
        />
      </Card>
      <FinalCheckFacts experiment={experiment} />
    </div>
  );
}

function lines(values: readonly string[], mono = false): ReactNode {
  if (values.length === 0) return NONE;
  return (
    <ul className={`experiment-lines${mono ? " mono" : ""}`}>
      {values.map((value, index) => (
        <li key={`${index} ${value}`}>{value}</li>
      ))}
    </ul>
  );
}

/** The final check, private: a person reading a shared tab isn't sent it. */
function FinalCheckFacts({ experiment }: { readonly experiment: Experiment }): ReactNode {
  const phone = usePhone();
  const { data, error } = useQuery(experimentQueries.finalCheck(experiment.id));
  return (
    <div data-private>
      <Card
        title="Final check"
        subtitle={
          <span className="experiment-private">
            <Icon name="lock" size={12} />
            {ONLY_USERS_SEE}
          </span>
        }
      >
        {error && <RefusalAlert title="The final check can't be read" error={error} />}
        {data && data.problems.length > 0 && (
          <Alert tone="warning" title="It can't run as it is">
            <ul className="refusal-reasons">
              {data.problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </Alert>
        )}
        {data?.finalCheck === null && <p className="dialog-text">{NONE}</p>}
        {data?.finalCheck && (
          <DescriptionList
            layout={phone ? "stacked" : "inline"}
            items={finalCheckItems(data.finalCheck)}
          />
        )}
      </Card>
    </div>
  );
}

function finalCheckItems({
  commandLine,
  dataFolder,
  label,
  better,
  timeLimitMinutes,
}: ExperimentFinalCheck): { label: string; value: string; mono?: boolean }[] {
  return [
    { label: "Command line", value: commandLine, mono: true },
    { label: "Data folder", value: dataFolder ?? NONE, mono: dataFolder !== null },
    {
      label: "The score",
      value: `The number after “${label}”. ${BETTER_NAMES[better]} is better.`,
    },
    { label: "Time limit", value: `${timeLimitMinutes} min` },
  ];
}
