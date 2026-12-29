import { useQuery } from "@tanstack/react-query";
import type { Task, TimelineStart } from "@the-office/contracts";
import { Button, ChartStrip, ChartSwatch, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { pipelineQueries } from "../../api/pipelines.ts";
import { BlockLoader } from "../../shell/block-loader.tsx";
import { NOT_STARTED } from "../../shell/work/work-words.ts";
import {
  KIND_LOOKS,
  KIND_NAMES,
  lengthWords,
  shownStretches,
  totalsOf,
  wholeWords,
  type ShownStretch,
} from "./task-timeline-words.ts";
import "./task-timeline.css";

/** The id of the Open Timeline button, which the Timeline's window returns focus to as it closes. */
export const OPEN_TIMELINE_BUTTON_ID = "open-task-timeline";

/** How many waits it names; the others are told as one figure. */
const NAMED_WAITS = 2;

/** The Task's latest start in short, at the foot of the Pipeline rail (spec §2.1.8). */
export function TimelineStrip({
  task,
  onOpen,
}: {
  readonly task: Task;
  readonly onOpen: () => void;
}): ReactNode {
  const timeline = useQuery(pipelineQueries.taskTimeline(task.id));
  const start = timeline.data?.starts.at(-1);
  if (start) return <StartInShort start={start} onOpen={onOpen} />;
  // One that hasn't started has no Timeline to wait for, nor to miss.
  if (timeline.data || NOT_STARTED.includes(task.state)) return null;
  if (!timeline.error) {
    return (
      <div className="timeline-strip timeline-strip-loading">
        <BlockLoader shape="text" count={1} label="Loading where its time went…" />
      </div>
    );
  }
  return (
    <div className="timeline-strip">
      <span className="chart-quiet" role="alert">
        Couldn&apos;t read where its time went.
      </span>
      <Button
        size="sm"
        variant="ghost"
        loading={timeline.isFetching}
        onClick={() => void timeline.refetch()}
      >
        Try again
      </Button>
    </div>
  );
}

function StartInShort({
  start,
  onOpen,
}: {
  readonly start: TimelineStart;
  readonly onOpen: () => void;
}): ReactNode {
  const { ran, waits } = totalsOf(start);
  const more = waits.slice(NAMED_WAITS).reduce((sum, { length }) => sum + length, 0);
  return (
    <div className="timeline-strip" role="group" aria-label="Timeline">
      <div className="timeline-strip-words">
        <strong>{wholeWords(start)}</strong>
        <span>
          <ChartSwatch look={KIND_LOOKS.working} />
          Its Stages ran {lengthWords(ran)}
        </span>
        {waits.slice(0, NAMED_WAITS).map(({ kind, length }) => (
          <span key={kind}>
            <ChartSwatch look={KIND_LOOKS[kind]} />
            {KIND_NAMES[kind]} {lengthWords(length)}
          </span>
        ))}
        {more > 0 && <span className="chart-quiet">and {lengthWords(more)} more</span>}
      </div>
      <Button
        id={OPEN_TIMELINE_BUTTON_ID}
        size="sm"
        variant="ghost"
        iconLeft={<Icon name="activity" size={12} />}
        aria-haspopup="dialog"
        onClick={onOpen}
      >
        Open Timeline
      </Button>
      <StretchesStrip stretches={shownStretches(start, [], false)} />
    </div>
  );
}

/** Every stretch in one thin bar, to scale. */
export function StretchesStrip({
  stretches,
}: {
  readonly stretches: readonly ShownStretch[];
}): ReactNode {
  return (
    <ChartStrip
      parts={stretches.map(({ id, kind, length }) => ({
        id,
        look: KIND_LOOKS[kind],
        size: length,
      }))}
    />
  );
}
