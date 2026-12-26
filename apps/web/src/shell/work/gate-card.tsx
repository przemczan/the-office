import { useQuery } from "@tanstack/react-query";
import type { Role, Task, TaskStages } from "@the-office/contracts";
import { Badge, Button } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { projectQueries } from "../../api/projects.ts";
import { clockOf } from "../time.ts";
import { ContinueRefused, useContinuingAtGate } from "./gate-actions.tsx";
import {
  autoModeGateLines,
  continueAtGateLabel,
  definitionOfDoneFact,
  gateFactsLine,
  gateHeading,
  gateQuestion,
  statementsAtTheCheck,
  testsBeforeGate,
} from "./gate-card-words.ts";
import { GateStatements } from "./gate-statements.tsx";
import { GateWindow, type GateStep } from "./gate-window.tsx";
import { SEND_BACK_WITH_NOTES, type WaitingGate } from "./gate-words.ts";
import "./gate.css";

/**
 * The Gate a Task waits at, in the Task's Needs you card, on Now and in the Needs you panel (spec
 * §4): what it waits for, a line of its facts, Continue and Show details. Everything else at the
 * Gate is in its window. A Routine's wait before publishing has Send back and Drop on the card too.
 */
export function GateCard({
  task,
  taskStages,
  waiting,
  roles,
}: {
  readonly task: Task;
  readonly taskStages: TaskStages;
  readonly waiting: WaitingGate;
  readonly roles: readonly Role[] | undefined;
}): ReactNode {
  const [details, setDetails] = useState<{ readonly openedAt?: GateStep }>();
  const continuing = useContinuingAtGate(task, waiting);
  const changes = useQuery(projectQueries.taskChanges(task.projectId, task.id)).data;
  const stages = taskStages.stages ?? [];
  const reachedAt = stages
    .find(({ stage }) => stage.key === waiting.gate.key)
    ?.runs.at(-1)?.startedAt;
  const statements = statementsAtTheCheck(task, taskStages, waiting);
  const autoModeLines = autoModeGateLines(
    stages.find(({ stage }) => stage.key === waiting.gate.key)?.runs.at(-1)?.gateDecision,
    roles,
  );
  return (
    <section className="message gate-card" aria-label={`Gate · ${waiting.gate.name}`}>
      <div className="message-by">
        <Badge tone="accent">Gate</Badge>
        {gateHeading(waiting)}
        {reachedAt !== undefined && <span className="needs-you-time">{clockOf(reachedAt)}</span>}
      </div>
      <div className="message-text gate-question">{gateQuestion(waiting)}</div>
      <p className="gate-facts-line">
        {gateFactsLine(
          changes?.files.length,
          testsBeforeGate(taskStages.testResults, stages, waiting),
          definitionOfDoneFact(task, taskStages),
        )}
      </p>
      {autoModeLines.map((line) => (
        <p key={line} className="gate-facts-line">
          {line}
        </p>
      ))}
      <GateStatements {...statements} />
      <div className="gate-actions">
        <Button
          variant="accent"
          loading={continuing.isPending}
          disabled={continuing.isPending}
          onClick={() => continuing.mutate()}
        >
          {continueAtGateLabel(waiting, statements)}
        </Button>
        <Button variant="secondary" onClick={() => setDetails({})}>
          Show details
        </Button>
        {waiting.readyToPublish && (
          <>
            {waiting.sendBackTargets.length > 0 && (
              <Button
                variant="secondary"
                disabled={continuing.isPending}
                onClick={() => setDetails({ openedAt: "send-back" })}
              >
                {SEND_BACK_WITH_NOTES}
              </Button>
            )}
            <Button
              variant="danger"
              disabled={continuing.isPending}
              onClick={() => setDetails({ openedAt: "drop" })}
            >
              Drop
            </Button>
          </>
        )}
      </div>
      {continuing.error && <ContinueRefused error={continuing.error} />}
      {details && (
        <GateWindow
          task={task}
          taskStages={taskStages}
          waiting={waiting}
          roles={roles}
          openedAt={details.openedAt}
          onClose={() => setDetails(undefined)}
        />
      )}
    </section>
  );
}
