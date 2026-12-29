import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { Task, TaskTimeline, TimelineStart } from "@the-office/contracts";
import {
  Alert,
  Button,
  ChartBlock,
  ChartKey,
  ChartPanel,
  ChartRead,
  ChartSwatch,
  ChartWithPanel,
  DataTable,
  Dialog,
  Icon,
  LanesChart,
  SegmentedControl,
  Switch,
  usePhone,
  type ChartLane,
  type DataTableColumn,
  type LanesChartBar,
} from "@the-office/ui";
import { useMemo, useState, type ReactNode } from "react";
import { pipelineQueries } from "../../api/pipelines.ts";
import { BlockLoader } from "../../shell/block-loader.tsx";
import { clockOf, weekdayOf } from "../../shell/time.ts";
import { StageMark } from "./stage-mark.tsx";
import {
  alsoKindWords,
  alsoWords,
  coversSeveralDays,
  FOLDS_OVER_MS,
  foldsByItself,
  hasLongWait,
  isWait,
  KIND_LOOKS,
  KIND_NAMES,
  lanesOf,
  lengthWords,
  longestIndex,
  opensWords,
  planningWords,
  rangeWords,
  sentenceWords,
  shareWords,
  shownStretches,
  startChoiceWords,
  startNoteWords,
  stretchLengthWords,
  stretchName,
  stretchTimesWords,
  totalsOf,
  whereWords,
  wholeWords,
  type ShownStretch,
  type TimelineLane,
} from "./task-timeline-words.ts";
import { TimelineList } from "./timeline-list.tsx";
import { StretchesStrip } from "./timeline-strip.tsx";
import { useOpenPlanningThread } from "./use-planning.ts";
import "./task-timeline.css";

export interface TimelineWindowProps {
  readonly task: Task;
  /** Closes the window and opens the run in its Stage's history. */
  readonly onOpenRun: (stageKey: string, runId: string) => void;
  /** Closes the window for something it opened elsewhere on the page. */
  readonly onLeave: () => void;
  readonly onClose: () => void;
}

/** Where the Task's hours went, whole (spec §2.1.8, screens/task-page.md "Timeline"). */
export function TimelineWindow({
  task,
  onOpenRun,
  onLeave,
  onClose,
}: TimelineWindowProps): ReactNode {
  const read = useQuery(pipelineQueries.taskTimeline(task.id));
  const [chosenStart, setChosenStart] = useState<number>();
  const starts = read.data?.starts ?? [];
  const start = starts.find(({ number }) => number === chosenStart) ?? starts.at(-1);
  const openerOf = useStretchOpener(task.id, onOpenRun, onLeave);
  return (
    <Dialog
      size="extra-large"
      maximizable
      title={`Timeline: ${task.title}`}
      unsavedChanges={false}
      onClose={onClose}
    >
      {read.data && start ? (
        <StartTimeline
          key={start.number}
          taskId={task.id}
          start={start}
          isLatest={start === starts.at(-1)}
          stages={read.data.stages}
          startSwitch={
            starts.length > 1 && (
              <StartSwitch starts={starts} shown={start} onChoose={setChosenStart} />
            )
          }
          openerOf={openerOf}
        />
      ) : read.data ? (
        <p className="chart-quiet">It hasn&apos;t started, so it has no Timeline yet.</p>
      ) : (
        <ChartRead
          failure={
            read.error
              ? {
                  title: "Couldn't read this Task's Timeline",
                  words: "The Office didn't answer. The Task itself isn't affected.",
                  trying: read.isFetching,
                  onTryAgain: () => void read.refetch(),
                }
              : undefined
          }
          loader={<BlockLoader shape="text" count={6} label="Loading the Timeline…" />}
        />
      )}
    </Dialog>
  );
}

/** What opens a stretch's run, Decision or Thread; undefined when there is nothing to open. */
type OpenerOf = (opens: ShownStretch["opens"]) => (() => void) | undefined;

function useStretchOpener(
  taskId: string,
  onOpenRun: TimelineWindowProps["onOpenRun"],
  onLeave: () => void,
): OpenerOf {
  const navigate = useNavigate({ from: "/tasks/$taskId" });
  const openPlanningThread = useOpenPlanningThread(taskId);
  const stages = useQuery(pipelineQueries.taskStages(taskId)).data?.stages;
  const openThread = (threadId: string, decisionId?: string): void => {
    onLeave();
    void navigate({
      search: ({ decision: _shown, ...search }) => ({
        ...search,
        taskThread: threadId,
        ...(decisionId !== undefined && { decision: decisionId }),
      }),
      resetScroll: false,
    });
  };
  return (opens) => {
    switch (opens?.kind) {
      case "run": {
        // A Stage taken out of the Task's Pipeline has no history to open.
        const isInPipeline = stages?.some(({ stage }) => stage.key === opens.stageKey);
        return isInPipeline ? () => onOpenRun(opens.stageKey, opens.runId) : undefined;
      }
      case "decision":
        return () => openThread(opens.threadId, opens.decisionId);
      case "consultation":
        return () => openThread(opens.threadId);
      case "planning":
        return (
          openPlanningThread &&
          (() => {
            onLeave();
            openPlanningThread();
          })
        );
      case undefined:
        return undefined;
    }
  };
}

function StartSwitch({
  starts,
  shown,
  onChoose,
}: {
  readonly starts: readonly TimelineStart[];
  readonly shown: TimelineStart;
  readonly onChoose: (number: number) => void;
}): ReactNode {
  return (
    <div className="timeline-starts" role="group" aria-label="Start">
      <span className="chart-quiet">Start</span>
      <SegmentedControl
        size="sm"
        options={starts.map((start) => ({
          value: String(start.number),
          label: startChoiceWords(start, starts.length),
        }))}
        value={String(shown.number)}
        onChange={(number) => onChoose(Number(number))}
      />
      <span className="chart-quiet">{startNoteWords(shown)}</span>
    </div>
  );
}

function StartTimeline({
  taskId,
  start,
  isLatest,
  stages,
  startSwitch,
  openerOf,
}: {
  readonly taskId: string;
  readonly start: TimelineStart;
  readonly isLatest: boolean;
  readonly stages: TaskTimeline["stages"];
  readonly startSwitch: ReactNode;
  readonly openerOf: OpenerOf;
}): ReactNode {
  const phone = usePhone();
  const [asTable, setAsTable] = useState(false);
  const [foldChosen, setFoldChosen] = useState<boolean>();
  const [showsPlanning, setShowsPlanning] = useState(false);
  const [pickedKind, setPickedKind] = useState<string>();
  // Null once the phone's list closed the one that was open.
  const [pickedId, setPickedId] = useState<string | null>();
  const stretches = useMemo(
    () => shownStretches(start, stages, showsPlanning),
    [start, stages, showsPlanning],
  );
  const totals = totalsOf(start);
  const planning = planningWords(start);
  const foldOffered = !phone && !asTable && hasLongWait(stretches);
  const folds = foldOffered && (foldChosen ?? foldsByItself(start));
  const found = stretches.findIndex(({ id }) => id === pickedId);
  const picked = found === -1 ? longestIndex(stretches) : found;
  const pick = (index: number): void => setPickedId(stretches[index]?.id);
  const isDimmed = ({ kind }: ShownStretch): boolean =>
    pickedKind !== undefined && kind !== pickedKind;
  const details = (
    <StretchDetails stretches={stretches} index={picked} onPick={pick} openerOf={openerOf} />
  );
  return (
    <ChartBlock
      heading={sentenceWords(start)}
      note={rangeWords(start)}
      controls={
        <>
          {foldOffered && (
            <Switch size="sm" label="Fold long waits" checked={folds} onChange={setFoldChosen} />
          )}
          {planning !== undefined && (
            <Switch
              size="sm"
              label="Show Planning"
              checked={showsPlanning}
              onChange={setShowsPlanning}
            />
          )}
        </>
      }
      asTable={asTable}
      onAsTable={setAsTable}
      table={<StretchTable stretches={stretches} />}
      chart={
        phone ? (
          <div className="timeline-phone">
            <StretchesStrip stretches={stretches} />
            <TimelineList
              stretches={stretches}
              open={pickedId === null ? undefined : picked}
              onOpen={(index) => (index === undefined ? setPickedId(null) : pick(index))}
              isDimmed={isDimmed}
              details={details}
            />
          </div>
        ) : (
          <ChartWithPanel
            chart={
              <StretchLanes
                taskId={taskId}
                start={start}
                isLatest={isLatest}
                stages={stages}
                stretches={stretches}
                picked={picked}
                onPick={pick}
                folds={folds}
                isDimmed={isDimmed}
              />
            }
            panel={details}
          />
        )
      }
    >
      {startSwitch}
      {start.partlyKept && (
        <Alert tone="info" title="Part of this one wasn't kept">
          It ran before The Office kept when a Task joins the queue, so it begins at its Start. What
          stood still for a reason nobody kept shows as No record.
        </Alert>
      )}
      {planning !== undefined && <p className="chart-quiet">{planning}</p>}
      <ChartKey
        label="Where the time went"
        items={totals.kinds.map(({ kind, length }) => ({
          id: kind,
          look: KIND_LOOKS[kind],
          name: KIND_NAMES[kind],
          figure: lengthWords(length),
          aside: shareWords(length, totals.whole),
        }))}
        picked={pickedKind}
        onPick={setPickedKind}
      />
    </ChartBlock>
  );
}

function StretchLanes({
  taskId,
  start,
  isLatest,
  stages,
  stretches,
  picked,
  onPick,
  folds,
  isDimmed,
}: {
  readonly taskId: string;
  readonly start: TimelineStart;
  readonly isLatest: boolean;
  readonly stages: TaskTimeline["stages"];
  readonly stretches: readonly ShownStretch[];
  readonly picked: number;
  readonly onPick: (index: number) => void;
  readonly folds: boolean;
  readonly isDimmed: (stretch: ShownStretch) => boolean;
}): ReactNode {
  const taskStages = useQuery(pipelineQueries.taskStages(taskId)).data?.stages;
  const severalDays = coversSeveralDays(stretches);
  const bars = stretches.map((stretch): LanesChartBar => ({
    id: stretch.id,
    laneId: stretch.laneId,
    look: KIND_LOOKS[stretch.kind],
    from: Date.parse(stretch.from),
    to: Date.parse(stretch.to),
    foldable: isWait(stretch),
    length: lengthWords(stretch.length),
    name: stretchName(stretch, severalDays),
    under: stretch.also.map(({ kind, from, to }) => ({
      look: KIND_LOOKS[kind],
      from: Date.parse(from),
      to: Date.parse(to),
    })),
    dimmed: isDimmed(stretch),
  }));
  const markOf = ({ stageKey, isPlanning }: TimelineLane): ReactNode => {
    if (stageKey === null) {
      return <Icon name={isPlanning ? "message-square" : "hourglass"} size={16} />;
    }
    const kind = stages.find(({ key }) => key === stageKey)?.kind ?? "agent";
    // An earlier start's Stages, and one taken out of the Pipeline, are over whatever the Task does.
    const state = isLatest && taskStages?.find(({ stage }) => stage.key === stageKey)?.state;
    return <StageMark taskStage={{ stage: { kind }, state: state || "done" }} />;
  };
  return (
    <LanesChart
      label="Timeline. Left and Right move between the stretches, Home and End go to the first and the last."
      bars={bars}
      whole={{
        name: "The whole Task",
        note: wholeWords(start),
        mark: <Icon name="activity" size={16} />,
      }}
      lanes={lanesOf(stretches, stages).map((lane): ChartLane => ({
        id: lane.id,
        name: lane.name,
        note: lane.note,
        mark: markOf(lane),
      }))}
      picked={picked}
      onPick={onPick}
      {...(folds && { foldsOver: FOLDS_OVER_MS })}
      foldedNote="Waits over an hour are folded and not to scale. A folded bar has two cuts and says how long it was."
      goesOn={start.running}
    />
  );
}

/** The stretch picked: how long, when, where, what happened and the way to it on the Task page. */
function StretchDetails({
  stretches,
  index,
  onPick,
  openerOf,
}: {
  readonly stretches: readonly ShownStretch[];
  readonly index: number;
  readonly onPick: (index: number) => void;
  readonly openerOf: OpenerOf;
}): ReactNode {
  const stretch = stretches[index];
  if (stretch === undefined) return null;
  const { kind, what, also, opens } = stretch;
  const open = openerOf(opens);
  return (
    <ChartPanel
      label="The stretch picked"
      title={KIND_NAMES[kind]}
      look={KIND_LOOKS[kind]}
      steps={{
        index,
        count: stretches.length,
        earlierLabel: "Earlier stretch",
        laterLabel: "Later stretch",
        onPick,
      }}
      figure={stretchLengthWords(stretch)}
      facts={[
        { name: "When", value: stretchTimesWords(stretch, coversSeveralDays(stretches)) },
        { name: "Where", value: whereWords(stretch) },
      ]}
      {...(open &&
        opens && {
          action: (
            <Button size="sm" variant="secondary" onClick={open}>
              {opensWords(opens)}
            </Button>
          ),
        })}
    >
      {what !== undefined && <p>{what}</p>}
      {also.map((other) => (
        <AlsoHeld key={`${other.kind} ${other.from}`} other={other} stretch={stretch} />
      ))}
    </ChartPanel>
  );
}

function AlsoHeld({
  other,
  stretch,
}: {
  readonly other: ShownStretch["also"][number];
  readonly stretch: ShownStretch;
}): ReactNode {
  return (
    <p className="timeline-also">
      <ChartSwatch look={KIND_LOOKS[other.kind]} />
      <span>
        <strong>{alsoWords(other, stretch)}.</strong> {other.what}
      </span>
    </p>
  );
}

const TABLE_COLUMNS: DataTableColumn<ShownStretch>[] = [
  {
    key: "from",
    header: "From",
    render: ({ from }) => `${weekdayOf(from)} ${clockOf(from)}`,
  },
  {
    key: "what",
    header: "What",
    render: ({ kind }) => (
      <span className="timeline-table-kind">
        <ChartSwatch look={KIND_LOOKS[kind]} />
        {KIND_NAMES[kind]}
      </span>
    ),
  },
  { key: "stage", header: "Stage", render: ({ place }) => place },
  { key: "round", header: "Round", align: "right", render: ({ round }) => round ?? "" },
  { key: "length", header: "How long", align: "right", render: stretchLengthWords },
  { key: "also", header: "Also", render: alsoKindWords },
];

function StretchTable({ stretches }: { readonly stretches: readonly ShownStretch[] }): ReactNode {
  return <DataTable columns={TABLE_COLUMNS} rows={[...stretches]} density="compact" />;
}
