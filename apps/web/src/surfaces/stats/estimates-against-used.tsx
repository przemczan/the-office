import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  STATS_ESTIMATES_RANGES,
  type ProjectFilter,
  type StatsEstimatedTask,
  type StatsEstimates,
  type StatsEstimatesRange,
} from "@the-office/contracts";
import {
  ChartDotSwatch,
  ChartPanel,
  ChartRead,
  ChartWithPanel,
  DataTable,
  DotsChart,
  Select,
  type ChartDotShape,
} from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { statsQueries } from "../../api/telemetry.ts";
import { BlockLoader } from "../../shell/block-loader.tsx";
import { tokensShort } from "../../shell/conversation/context-words.ts";
import {
  AXES_COVER,
  BAND_FACTOR,
  basisWords,
  CHART_LABEL,
  CHART_NOTE,
  COULDNT_READ_ESTIMATES,
  emptyText,
  ESTIMATE,
  ESTIMATED,
  ESTIMATED_TOKENS,
  ESTIMATES_AGAINST_USED,
  ESTIMATES_RANGE_LABELS,
  EVERY_PIPELINE,
  furthestFromEstimate,
  LARGER_ESTIMATE,
  leftOutWords,
  LOADING_ESTIMATES,
  NO_ESTIMATES_YET,
  NO_PIPELINE,
  ofPipeline,
  OPEN_THE_TASK,
  PICKED_TASK,
  PIPELINE,
  ratioOf,
  REMOVED_PIPELINE,
  SMALLER_ESTIMATE,
  SOURCE_LABELS,
  timesFigure,
  TIMES_ITS_ESTIMATE,
  timesItsEstimateWords,
  TOKENS_USED,
  USED,
  USED_COUNTS,
  USED_LESS,
  USED_MORE,
  verdictOn,
  WHEN_DONE,
} from "./estimates-words.ts";
import { StatsBlock, TableToggle } from "./stats-parts.tsx";
import { plural, TASK } from "./stats-words.ts";

/** A learnt estimate's mark and the Planner's own, in the verdicts and the chart alike. */
const SHAPES: Readonly<Record<StatsEstimatedTask["basis"]["source"], ChartDotShape>> = {
  history: "disc",
  planner: "diamond",
};

const RANGE_OPTIONS = STATS_ESTIMATES_RANGES.map((range) => ({
  value: range,
  label: ESTIMATES_RANGE_LABELS[range],
}));

/** The Pipeline select's value for every Pipeline, which no Pipeline's id is. */
const EVERY = "";

/**
 * Whether the Usage estimates are to be trusted (spec 2.11.2): a dot per done Task, its estimated
 * tokens against those it used. From The Office's own database, so it shows with and without Grafana.
 */
export function EstimatesAgainstUsed({
  className,
  filter,
}: {
  readonly className: string;
  readonly filter: ProjectFilter;
}): ReactNode {
  const [range, setRange] = useState<StatsEstimatesRange>("90d");
  const [chosenPipelineId, setChosenPipelineId] = useState(EVERY);
  const [asTable, setAsTable] = useState(false);
  const read = useQuery({
    ...statsQueries.estimates(filter, range),
    placeholderData: keepPreviousData,
  });
  const pipelines = read.data?.pipelines ?? [];
  // Another range or Project filter may have no Task of the Pipeline picked before.
  const pipelineId = pipelines.find(({ id }) => id === chosenPipelineId)?.id;
  const shown = read.data && ofPipeline(read.data, pipelineId);
  const hasTasks = shown !== undefined && shown.tasks.length > 0;
  return (
    <StatsBlock
      id="estimates"
      className={className}
      title={ESTIMATES_AGAINST_USED}
      when={hasTasks ? plural(shown.tasks.length, "done Task", "done Tasks") : undefined}
      loading={false}
      loaderLabel={LOADING_ESTIMATES}
      tools={
        <>
          <Select
            size="sm"
            aria-label={WHEN_DONE}
            options={RANGE_OPTIONS}
            value={range}
            onChange={(value) =>
              setRange(STATS_ESTIMATES_RANGES.find((each) => each === value) ?? range)
            }
          />
          <Select
            size="sm"
            aria-label={PIPELINE}
            options={[
              { value: EVERY, label: EVERY_PIPELINE },
              ...pipelines.map(({ id, name }) => ({ value: id, label: name ?? REMOVED_PIPELINE })),
            ]}
            value={pipelineId ?? EVERY}
            onChange={setChosenPipelineId}
          />
          {hasTasks && <TableToggle asTable={asTable} onToggle={() => setAsTable(!asTable)} />}
        </>
      }
    >
      {read.data === undefined || shown === undefined ? (
        <ChartRead
          failure={
            read.error
              ? {
                  title: COULDNT_READ_ESTIMATES,
                  words: read.error.message,
                  trying: read.isFetching,
                  onTryAgain: () => void read.refetch(),
                }
              : undefined
          }
          loader={<BlockLoader shape="lines" label={LOADING_ESTIMATES} />}
        />
      ) : (
        <div className="stats-estimates">
          {hasTasks ? (
            <>
              <Verdicts tasks={shown.tasks} />
              {asTable ? (
                <EstimatesTable tasks={shown.tasks} />
              ) : (
                <EstimatesChart tasks={shown.tasks} pipelines={pipelines} />
              )}
              <p className="chart-quiet">
                {[leftOutWords(shown, read.data.keptSince), USED_COUNTS].filter(Boolean).join(" ")}
              </p>
            </>
          ) : (
            <div className="stats-estimates-empty">
              <p>{NO_ESTIMATES_YET}</p>
              <p className="chart-quiet">{emptyText(read.data.keptSince)}</p>
            </div>
          )}
        </div>
      )}
    </StatsBlock>
  );
}

function Verdicts({ tasks }: { readonly tasks: readonly StatsEstimatedTask[] }): ReactNode {
  return (
    <ul className="stats-verdicts">
      {(["history", "planner"] as const).map((source) => {
        const { title, text } = verdictOn(source, tasks);
        return (
          <li key={source}>
            <ChartDotSwatch shape={SHAPES[source]} />
            <b>{title}</b>
            <span>{text}</span>
          </li>
        );
      })}
    </ul>
  );
}

function EstimatesChart({
  tasks,
  pipelines,
}: {
  /** The smallest estimate first. */
  readonly tasks: readonly StatsEstimatedTask[];
  readonly pipelines: StatsEstimates["pipelines"];
}): ReactNode {
  const [pickedTaskId, setPickedTaskId] = useState<string>();
  // The Task picked may have gone with another range or Pipeline.
  const kept = tasks.findIndex(({ taskId }) => taskId === pickedTaskId);
  const picked = kept === -1 ? furthestFromEstimate(tasks) : kept;
  const pick = (index: number): void => setPickedTaskId(tasks[index]?.taskId);
  const task = tasks[picked];
  if (task === undefined) return null;
  return (
    <ChartWithPanel
      chart={
        <DotsChart
          label={CHART_LABEL}
          dots={tasks.map(({ taskId, title, basis, estimatedTokens, usedTokens }) => ({
            id: taskId,
            shape: SHAPES[basis.source],
            across: estimatedTokens,
            up: usedTokens,
            name: `${title}: estimated ${tokensShort(estimatedTokens)}, used ${tokensShort(usedTokens)}`,
          }))}
          picked={picked}
          onPick={pick}
          covers={AXES_COVER}
          acrossLabel={ESTIMATED_TOKENS}
          upLabel={TOKENS_USED}
          valueWords={tokensShort}
          aboveWords={USED_MORE}
          belowWords={USED_LESS}
          bandFactor={BAND_FACTOR}
          note={CHART_NOTE}
        />
      }
      panel={
        <ChartPanel
          label={PICKED_TASK}
          title={task.title}
          steps={{
            index: picked,
            count: tasks.length,
            earlierLabel: SMALLER_ESTIMATE,
            laterLabel: LARGER_ESTIMATE,
            onPick: pick,
          }}
          figure={timesItsEstimateWords(ratioOf(task))}
          facts={[
            { name: ESTIMATED, value: tokensShort(task.estimatedTokens) },
            { name: USED, value: tokensShort(task.usedTokens) },
            { name: ESTIMATE, value: basisWords(task.basis) },
            { name: PIPELINE, value: pipelineWords(task.pipelineId, pipelines) },
          ]}
          action={
            <Link to="/tasks/$taskId" params={{ taskId: task.taskId }} className="link-button">
              {OPEN_THE_TASK}
            </Link>
          }
        />
      }
    />
  );
}

function pipelineWords(pipelineId: string | null, pipelines: StatsEstimates["pipelines"]): string {
  if (pipelineId === null) return NO_PIPELINE;
  return pipelines.find(({ id }) => id === pipelineId)?.name ?? REMOVED_PIPELINE;
}

interface EstimateRow {
  readonly id: string;
  readonly task: StatsEstimatedTask;
}

function EstimatesTable({ tasks }: { readonly tasks: readonly StatsEstimatedTask[] }): ReactNode {
  const rows: EstimateRow[] = tasks
    .toSorted((first, second) => ratioOf(second) - ratioOf(first))
    .map((task) => ({ id: task.taskId, task }));
  return (
    <div className="stats-table">
      <DataTable<EstimateRow>
        narrow="own-box"
        density="compact"
        stickyHeader
        columns={[
          {
            key: "task",
            header: TASK,
            wrap: true,
            render: ({ task }) => (
              <Link
                to="/tasks/$taskId"
                params={{ taskId: task.taskId }}
                className="stats-task-link stats-estimates-task"
              >
                {task.title}
              </Link>
            ),
          },
          {
            key: "times",
            header: TIMES_ITS_ESTIMATE,
            align: "right",
            render: ({ task }) => timesFigure(ratioOf(task)),
          },
          {
            key: "estimated",
            header: ESTIMATED,
            align: "right",
            render: ({ task }) => tokensShort(task.estimatedTokens),
          },
          {
            key: "used",
            header: USED,
            align: "right",
            render: ({ task }) => tokensShort(task.usedTokens),
          },
          {
            key: "estimate",
            header: ESTIMATE,
            render: ({ task }) => SOURCE_LABELS[task.basis.source],
          },
        ]}
        rows={rows}
      />
    </div>
  );
}
