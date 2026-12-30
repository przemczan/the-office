import type {
  DrawnChart,
  DrawnComparison,
  DrawnPart,
  DrawnStatCards,
  DrawnTaskList,
} from "@the-office/contracts";
import { DataTable, FiguresChart, SharesChart, StatCard } from "@the-office/ui";
import type { CSSProperties, ReactNode } from "react";
import { RecordMention } from "../record-mention.tsx";

/** A part of an answer drawn with The Office's own components, its Copy button in its head. */
export function DrawnPartView({
  part,
  copy,
}: {
  readonly part: DrawnPart;
  readonly copy: ReactNode;
}): ReactNode {
  switch (part.part) {
    case "chart":
      return <Chart chart={part} copy={copy} />;
    case "stat-cards":
      return <StatCards cards={part.cards} copy={copy} />;
    case "comparison":
      return <Comparison comparison={part} copy={copy} />;
    case "task-list":
      return <TaskList list={part} copy={copy} />;
  }
}

interface Copied {
  readonly copy: ReactNode;
}

function Chart({ chart, copy }: { readonly chart: DrawnChart } & Copied): ReactNode {
  const { kind, title, labels, series } = chart;
  if (kind !== "donut") {
    return (
      <FiguresChart kind={kind} title={title} labels={labels} series={series} controls={copy} />
    );
  }
  const values = series[0]?.values ?? [];
  const shares = labels.map((label, index) => ({ label, value: values[index] ?? 0 }));
  return <SharesChart title={title} shares={shares} controls={copy} />;
}

/** A longer value is words rather than a figure: its card takes a whole row, its size a text's. */
const LONGEST_FIGURE = 16;
const WHOLE_ROW: CSSProperties = { gridColumn: "1 / -1" };

function StatCards({ cards, copy }: Pick<DrawnStatCards, "cards"> & Copied): ReactNode {
  return (
    <>
      <div className="drawn-stat-copy">{copy}</div>
      <div className="drawn-stat-cards">
        {cards.map(({ label, value, note }, index) => (
          <StatCard
            key={index}
            label={label}
            value={<StatValue value={value} />}
            style={value.length > LONGEST_FIGURE ? WHOLE_ROW : undefined}
            footer={note}
          />
        ))}
      </div>
    </>
  );
}

function StatValue({ value }: { readonly value: string }): ReactNode {
  const long = value.length > LONGEST_FIGURE;
  return <span className={long ? "drawn-stat-value long" : "drawn-stat-value"}>{value}</span>;
}

function Titled({
  title,
  copy,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
} & Copied): ReactNode {
  return (
    <figure className="drawn-figure">
      <figcaption>
        <span>{title}</span>
        {copy}
      </figcaption>
      {children}
    </figure>
  );
}

function Comparison({
  comparison,
  copy,
}: { readonly comparison: DrawnComparison } & Copied): ReactNode {
  const { title, sides, rows } = comparison;
  const columns = [
    { key: "label", header: "", wrap: true },
    ...sides.map((side, index) => ({
      key: `side-${index}`,
      header: side,
      wrap: true,
      render: ({ values }: { readonly values: readonly string[] }) => values[index],
    })),
  ];
  const tableRows = rows.map((row, id) => ({ id, ...row }));
  return (
    <Titled title={title} copy={copy}>
      <div className="drawn-comparison" style={{ "--sides": sides.length } as CSSProperties}>
        <DataTable columns={columns} rows={tableRows} density="compact" narrow="stacked-rows" />
      </div>
    </Titled>
  );
}

type DrawnTask = DrawnTaskList["tasks"][number];

const TASK_COLUMNS = [
  {
    key: "title",
    header: "Task",
    wrap: true,
    render: ({ id, title }: DrawnTask) => (
      <RecordMention link={{ kind: "task", taskId: id }} written={title} />
    ),
  },
  { key: "state", header: "State", wrap: true },
  { key: "note", header: "Note", muted: true, wrap: true },
];

function TaskList({
  list: { title, tasks },
  copy,
}: { readonly list: DrawnTaskList } & Copied): ReactNode {
  const columns = tasks.some(({ note }) => note !== undefined)
    ? TASK_COLUMNS
    : TASK_COLUMNS.filter(({ key }) => key !== "note");
  const rows = tasks.map((task, row) => ({ ...task, row }));
  return (
    <Titled title={title} copy={copy}>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey="row"
        density="compact"
        narrow="stacked-rows"
      />
    </Titled>
  );
}
