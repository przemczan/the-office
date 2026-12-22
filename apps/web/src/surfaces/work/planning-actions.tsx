import { useQuery } from "@tanstack/react-query";
import type { Readiness, Task, TaskSummary } from "@the-office/contracts";
import { Button, Dialog, Icon, IconButton, Switch, Tooltip } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { taskQueries } from "../../api/work.ts";
import { usePlanner } from "../../shell/work/use-planner.ts";
import { ActionToneIcon, type RecordAction } from "./record-actions.tsx";
import {
  useMakingAPlan,
  useMarkingReady,
  useMovingBackToBacklog,
  useOpenPlannersTab,
  usePlannersThreadOpen,
  usePlanning,
  useReadinessLines,
  useStartingAutoMode,
} from "./use-planning.ts";

/**
 * What moves a Task along in planning, Back to Backlog, Plan with and Mark Ready, each while it is
 * offered.
 */
export function usePlanningActions(task: TaskSummary): RecordAction[] {
  return [useBackToBacklogAction(task), usePlanWithAction(task), useMarkReadyAction(task)].filter(
    (action) => action !== undefined,
  );
}

/**
 * "Plan with Jan" on a Task in Backlog: opens the Planner's planning Thread for the user to talk it
 * through first, the Task still in Backlog with all its actions, and shows the Planner's tab. Once
 * that Thread is open it only shows the tab. None while nobody is the Planner, as planning would be
 * refused.
 */
function usePlanWithAction(task: TaskSummary): RecordAction | undefined {
  const planner = usePlanner();
  const planning = usePlanning();
  const openPlannersTab = useOpenPlannersTab();
  // Only what is read already: the Task page reads its conversation, a board card reads nothing,
  // and opening it again finds the Thread open.
  const threadOpen = usePlannersThreadOpen(task.id, false);
  if (!planner || task.state !== "backlog") return undefined;
  return {
    key: "plan-with",
    label: `Plan with ${planner.card.name}`,
    icon: "map",
    tone: "plan",
    pending: planning.isPending,
    onSelect: () => (threadOpen ? void openPlannersTab(task.id) : planning.mutate(task)),
  };
}

/**
 * Back to Backlog on a Task in Planning, or in Ready before it starts, in the hold zone: it goes
 * back to Backlog with its Plan, Definition of Done, Pipeline proposal and planning Thread kept, not
 * confirmed. Not on a Ready Task The Office made for its own work, which nobody plans.
 */
function useBackToBacklogAction(task: TaskSummary): RecordAction | undefined {
  const moving = useMovingBackToBacklog();
  const offered = task.state === "planning" || (task.state === "ready" && task.madeFor === null);
  if (!offered) return undefined;
  return {
    key: "back-to-backlog",
    label: "Back to Backlog",
    icon: "undo-2",
    // It rearranges, as Back to Shaping does: no tone (docs/spec/4.1-ui-rules.md, Action tones).
    variant: "secondary",
    zone: "hold",
    hint: "Move it back to Backlog, its Plan and Definition of Done kept, not confirmed",
    pending: moving.isPending,
    onSelect: () => moving.mutate(task),
  };
}

/**
 * Make a plan on a Task in Backlog, beside its Auto mode switch: the Planner plans from the title
 * and the Description at once. The switch starts at the Task's own Auto mode (its own switch, or its
 * Initiative's), else at the remembered default; the choice made with Make a plan becomes the
 * Task's own switch and the remembered default. Nothing while nobody is the Planner, as planning would be refused.
 */
export function MakeAPlan({ task }: { readonly task: TaskSummary }): ReactNode {
  const planner = usePlanner();
  const making = useMakingAPlan();
  const starting = useStartingAutoMode(task);
  const [chosen, setChosen] = useState<boolean>();
  if (!planner || task.state !== "backlog") return null;
  const autoMode = chosen ?? starting;
  return (
    <div className="make-a-plan">
      <Button
        variant="primary"
        iconLeft={<Icon name="map" size={14} />}
        loading={making.isPending}
        onClick={() => making.mutate({ task, autoMode })}
      >
        Make a plan
      </Button>
      <Switch checked={autoMode} onChange={setChosen} label="Auto mode" />
    </div>
  );
}

/**
 * The board card's Plan, an icon: as Make a plan, in the Task's Auto mode, which its tooltip names,
 * as a card has no room for the switch.
 */
export function PlanOnCardButton({ task }: { readonly task: TaskSummary }): ReactNode {
  const planner = usePlanner();
  const making = useMakingAPlan();
  const autoMode = task.autoMode;
  if (!planner || task.state !== "backlog") return null;
  return (
    <Tooltip
      content={
        autoMode
          ? `Plan: ${planner.card.name} makes a plan in Auto mode: the Task is marked Ready without your Confirm.`
          : `Plan: ${planner.card.name} makes a plan for you to confirm. Auto mode is off.`
      }
    >
      <IconButton
        variant="secondary"
        size="xs"
        icon={<ActionToneIcon tone="plan" name="map" size={13} />}
        label="Plan"
        // The tooltip names it, rather than the browser's own title.
        title={undefined}
        disabled={making.isPending}
        onClick={() => making.mutate({ task, autoMode })}
      />
    </Tooltip>
  );
}

/** "Planning with Angela", and "in auto mode" when the Task won't wait for the user's Confirm. */
export function planningNoteWords(task: TaskSummary, planner: string | undefined): string {
  const planning = `Planning with ${planner ?? "whoever holds Plans"}`;
  return task.autoMode ? `${planning}, in auto mode` : planning;
}

/**
 * Mark Ready: in Planning and in Backlog, once a Pipeline is chosen and no Decision is open; in
 * Planning it shows disabled until then (Before Ready says why). With every line of "Before Ready"
 * met it marks the Task Ready at once; with the Plan or the Definition of Done not confirmed yet,
 * it asks first (`MarkReadyAnywayDialog`), and Mark Ready anyway confirms them as they stand.
 */
function useMarkReadyAction(task: TaskSummary): RecordAction | undefined {
  const marking = useMarkingReady();
  const lines = useReadinessLines(task);
  const [asking, setAsking] = useState(false);
  const offered = lines !== undefined && markReadyOffered(lines);
  // A board card's Task is a summary: the dialog reads its Plan and Definition of Done from the
  // Task itself, only once asking, so a board of cards reads no Task whole.
  const whole = useQuery({
    ...taskQueries.one(task.id),
    enabled: asking && !isWholeTask(task),
  }).data;
  if (task.state !== "planning" && !(task.state === "backlog" && offered)) return undefined;
  const texts = isWholeTask(task) ? task : whole;
  const unconfirmed = lines && texts ? unconfirmedWords(texts, lines) : [];
  return {
    key: "mark-ready",
    label: "Mark Ready",
    icon: "check",
    tone: "go",
    variant: "primary",
    disabled: !offered,
    pending: marking.isPending || (asking && texts === undefined),
    onSelect: () => {
      if (lines !== undefined && unconfirmedParts(lines).size > 0) setAsking(true);
      else marking.mutate({ task });
    },
    ...(asking &&
      texts !== undefined && {
        dialog: (
          <MarkReadyAnywayDialog
            task={task}
            unconfirmed={unconfirmed}
            pending={marking.isPending}
            onMarkReady={() =>
              marking.mutate(
                { task, confirmPlanAndDefinitionOfDone: true },
                { onSettled: () => setAsking(false) },
              )
            }
            onClose={() => setAsking(false)}
          />
        ),
      }),
  };
}

/** Mark Ready is offered once a Pipeline is chosen and no Decision is open. */
function markReadyOffered(lines: Readiness["lines"]): boolean {
  return lines
    .filter(({ part }) => part === "pipeline" || part === "decisions")
    .every(({ met }) => met);
}

/**
 * What Mark Ready anyway confirms as it stands, one sentence for each of the Plan and the
 * Definition of Done whose line isn't met: not written when it is empty, else not confirmed.
 */
export function unconfirmedWords(
  task: Pick<Task, "plan" | "definitionOfDone">,
  lines: Readiness["lines"],
): string[] {
  const unmet = unconfirmedParts(lines);
  const words: string[] = [];
  if (unmet.has("plan"))
    words.push(task.plan.trim() === "" ? "The Plan isn't written." : "The Plan isn't confirmed.");
  if (unmet.has("definition-of-done"))
    words.push(
      task.definitionOfDone.length === 0
        ? "The Definition of Done isn't written."
        : "The Definition of Done isn't confirmed.",
    );
  return words;
}

/** The Plan's and the Definition of Done's lines of "Before Ready" that aren't met. */
function unconfirmedParts(lines: Readiness["lines"]): Set<Readiness["lines"][number]["part"]> {
  return new Set(
    lines
      .filter(({ part, met }) => !met && (part === "plan" || part === "definition-of-done"))
      .map(({ part }) => part),
  );
}

/** Whether the Task is the whole Task, as its page reads it, rather than a list's summary. */
function isWholeTask(task: TaskSummary | Task): task is Task {
  return "plan" in task;
}

/** Asks before marking Ready a Task whose Plan or Definition of Done isn't confirmed. */
function MarkReadyAnywayDialog({
  task,
  unconfirmed,
  pending,
  onMarkReady,
  onClose,
}: {
  readonly task: TaskSummary;
  readonly unconfirmed: readonly string[];
  readonly pending: boolean;
  readonly onMarkReady: () => void;
  readonly onClose: () => void;
}): ReactNode {
  return (
    <Dialog
      size="small"
      title={`Mark ${task.title} Ready?`}
      onClose={onClose}
      actions={
        <Button variant="primary" loading={pending} onClick={onMarkReady}>
          Mark Ready anyway
        </Button>
      }
    >
      <div className="dialog-stack">
        <p className="dialog-text">{unconfirmed.join(" ")}</p>
        <p className="dialog-text">
          Marking it Ready confirms the Plan and the Definition of Done as they stand.
        </p>
      </div>
    </Dialog>
  );
}
