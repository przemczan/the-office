import { BarChart, DataTable, DonutChart, LineChart, StatCard } from "@the-office/ui";
import type { ReactNode } from "react";
import type { Chart, Comparison, Part, StatCards, TaskList } from "../../src/parts.ts";

/** One drawn part, the same whichever format the answer was written in. */
export function PartView({ part }: { readonly part: Part }): ReactNode {
  switch (part.part) {
    case "chart":
      return <ChartView chart={part} />;
    case "stat-cards":
      return <StatCardsView cards={part.cards} />;
    case "comparison":
      return <ComparisonView comparison={part} />;
    case "task-list":
      return <TaskListView list={part} />;
  }
}

function Titled({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <figure className="part">
      <figcaption>{title}</figcaption>
      {children}
    </figure>
  );
}

function ChartView({ chart }: { readonly chart: Chart }): ReactNode {
  const { kind, title, labels } = chart;
  const series = chart.series.map(({ name, values }) => ({ name, data: values }));
  if (kind === "donut") {
    const values = chart.series[0]?.values ?? [];
    const data = labels.map((label, index) => ({ label, value: values[index] ?? 0 }));
    return (
      <Titled title={title}>
        <DonutChart data={data} />
      </Titled>
    );
  }
  return (
    <Titled title={title}>
      {kind === "line" ? (
        <LineChart labels={labels} series={series} showLegend={series.length > 1} />
      ) : (
        <BarChart
          labels={labels}
          series={series}
          stacked={kind === "stacked-bar"}
          showLegend={series.length > 1}
        />
      )}
    </Titled>
  );
}

function StatCardsView({ cards }: StatCards): ReactNode {
  return (
    <div className="part stat-cards">
      {cards.map(({ label, value, note }) => (
        <StatCard key={label} label={label} value={value} footer={note} />
      ))}
    </div>
  );
}

function ComparisonView({ comparison }: { readonly comparison: Comparison }): ReactNode {
  const { title, sides, rows } = comparison;
  const columns = [
    { key: "label", header: "" },
    ...sides.map((side, index) => ({
      key: `side-${index}`,
      header: side,
      align: "right" as const,
    })),
  ];
  const tableRows = rows.map(({ label, values }, index) => ({
    id: index,
    label,
    ...Object.fromEntries(values.map((value, side) => [`side-${side}`, value])),
  }));
  return (
    <Titled title={title}>
      <DataTable columns={columns} rows={tableRows} density="compact" />
    </Titled>
  );
}

function TaskListView({ list }: { readonly list: TaskList }): ReactNode {
  const columns = [
    {
      key: "title",
      header: "Task",
      render: ({ id, title }: TaskList["tasks"][number]) => <a href={`/tasks/${id}`}>{title}</a>,
    },
    { key: "state", header: "State" },
    { key: "note", header: "", muted: true, wrap: true },
  ];
  return (
    <Titled title={list.title}>
      <DataTable columns={columns} rows={list.tasks} density="compact" />
    </Titled>
  );
}
