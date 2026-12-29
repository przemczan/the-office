import type { ReactNode } from "react";
import { Alert } from "../../../../design-system/components/feedback/Alert.jsx";
import { Button } from "../sized-controls.tsx";

export interface ChartFailure {
  readonly title: string;
  readonly words: string;
  /** Whether it is being read again. */
  readonly trying: boolean;
  readonly onTryAgain: () => void;
}

export interface ChartBlockProps {
  /** What the chart says: its heading, or the one sentence it comes to. */
  readonly heading: ReactNode;
  /** Under the heading: what it covers. */
  readonly note?: ReactNode;
  /** The switches and pickers of what it shows, before the table's. */
  readonly controls?: ReactNode;
  /** Between the head and the chart, for the table as well, such as the chart's key. */
  readonly children?: ReactNode;
  readonly chart: ReactNode;
  /** The same figures as a table. */
  readonly table: ReactNode;
  readonly asTable: boolean;
  readonly onAsTable: (asTable: boolean) => void;
}

/** A chart with its head, and the switch that shows its figures as a table instead. */
export function ChartBlock({
  heading,
  note,
  controls,
  children,
  chart,
  table,
  asTable,
  onAsTable,
}: ChartBlockProps): ReactNode {
  return (
    <div className="chart-block">
      <div className="chart-block-head">
        <div className="chart-block-words">
          <div className="chart-block-heading">{heading}</div>
          {note !== undefined && <p className="chart-quiet">{note}</p>}
        </div>
        <div className="chart-block-controls">
          {controls}
          <Button size="sm" variant="ghost" onClick={() => onAsTable(!asTable)}>
            {asTable ? "Show as a chart" : "Show as a table"}
          </Button>
        </div>
      </div>
      {children}
      {asTable ? table : chart}
    </div>
  );
}

export type ChartReadProps = {
  /** Why the figures couldn't be read; none while they are read. */
  readonly failure: ChartFailure | undefined;
  /** What stands in the chart's place while its figures are read for the first time. */
  readonly loader: ReactNode;
};

/** A chart's place until its figures are read: the loader, or what failed and a way to try again. */
export function ChartRead({ failure, loader }: ChartReadProps): ReactNode {
  if (failure === undefined) return loader;
  return (
    <Alert
      tone="danger"
      title={failure.title}
      action={
        <Button size="sm" loading={failure.trying} onClick={failure.onTryAgain}>
          Try again
        </Button>
      }
    >
      {failure.words}
    </Alert>
  );
}
