import {
  createLibrary,
  defineComponent,
  useIsStreaming,
  useRenderNode,
  type SubComponentOf,
} from "@openuidev/react-lang";
import type { ReactNode } from "react";
import { z } from "zod";
import { partSchema, type PartKind } from "../../src/parts.ts";
import { settledPart, streamingPart } from "./openui-part.ts";
import { PartView } from "./views.tsx";

/** A drawn part from the props OpenUI parsed: what has arrived while it streams, checked once it has. */
function OpenUiPart({
  part,
  props,
}: {
  readonly part: PartKind;
  readonly props: object;
}): ReactNode {
  const streaming = useIsStreaming();
  const read = partSchema.safeParse((streaming ? streamingPart : settledPart)(part, props));
  if (read.success) return <PartView part={read.data} />;
  return streaming ? <p className="drawing">Drawing…</p> : <p className="wrong">Can't be drawn</p>;
}

/** Only ever read by its parent, as a series of a chart or a row of a table. */
const readByParent = (): ReactNode => null;

const Series = defineComponent({
  name: "Series",
  description: "One series of a Chart, with one number per label",
  props: z.object({ name: z.string(), values: z.array(z.number()) }),
  component: readByParent,
});

const Chart = defineComponent({
  name: "Chart",
  description: "A chart. A donut has one series. At most 31 labels and 6 series",
  props: z.object({
    kind: z.enum(["bar", "stacked-bar", "line", "donut"]),
    title: z.string(),
    labels: z.array(z.string()),
    series: z.array(Series.ref),
  }),
  component: ({ props }) => <OpenUiPart part="chart" props={props} />,
});

const Stat = defineComponent({
  name: "Stat",
  description: 'One headline figure, its value already written out, such as "5.2 h"',
  props: z.object({ label: z.string(), value: z.string(), note: z.string().optional() }),
  component: readByParent,
});

const StatCards = defineComponent({
  name: "StatCards",
  description: "Up to 6 headline figures",
  props: z.object({ cards: z.array(Stat.ref) }),
  component: ({ props }) => <OpenUiPart part="stat-cards" props={props} />,
});

const Row = defineComponent({
  name: "Row",
  description: "One row of a Comparison, with one value per side",
  props: z.object({ label: z.string(), values: z.array(z.string()) }),
  component: readByParent,
});

const Comparison = defineComponent({
  name: "Comparison",
  description: "2 to 4 things side by side",
  props: z.object({ title: z.string(), sides: z.array(z.string()), rows: z.array(Row.ref) }),
  component: ({ props }) => <OpenUiPart part="comparison" props={props} />,
});

const Task = defineComponent({
  name: "Task",
  description: "One Task of a TaskList; id is the Task's full id",
  props: z.object({
    id: z.string(),
    title: z.string(),
    state: z.string(),
    note: z.string().optional(),
  }),
  component: readByParent,
});

const TaskList = defineComponent({
  name: "TaskList",
  description: "A list of Tasks",
  props: z.object({ title: z.string(), tasks: z.array(Task.ref) }),
  component: ({ props }) => <OpenUiPart part="task-list" props={props} />,
});

function DrawnParts({ parts }: { readonly parts: readonly SubComponentOf<object>[] }): ReactNode {
  const renderNode = useRenderNode();
  return <div className="drawn">{renderNode(parts)}</div>;
}

const Drawn = defineComponent({
  name: "Drawn",
  description: "Everything one fence draws, from top to bottom",
  props: z.object({
    parts: z.array(z.union([Chart.ref, StatCards.ref, Comparison.ref, TaskList.ref])),
  }),
  component: ({ props }) => <DrawnParts parts={props.parts} />,
});

export const library = createLibrary({
  root: "Drawn",
  components: [Drawn, Chart, Series, StatCards, Stat, Comparison, Row, TaskList, Task],
});
