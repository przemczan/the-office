import type { ReactNode } from "react";
import { Icon } from "../../../../design-system/components/core/Icon.jsx";
import { IconButton } from "../sized-controls.tsx";
import { ChartSwatch, type ChartLook } from "./chart-look.tsx";

/** A chart and the panel of what is picked in it: beside it, or under it where there is no room. */
export function ChartWithPanel({
  chart,
  panel,
}: {
  readonly chart: ReactNode;
  readonly panel: ReactNode;
}): ReactNode {
  return (
    <div className="chart-with-panel">
      <div className="chart-with-panel-columns">
        {chart}
        {panel}
      </div>
    </div>
  );
}

export interface ChartPanelSteps {
  /** Which one is picked, from 0, and among how many. */
  readonly index: number;
  readonly count: number;
  readonly earlierLabel: string;
  readonly laterLabel: string;
  readonly onPick: (index: number) => void;
}

export interface ChartPanelProps {
  /** What it is to screen readers, which hear it again as another is picked. */
  readonly label: string;
  readonly title: ReactNode;
  readonly look?: ChartLook;
  readonly steps?: ChartPanelSteps;
  /** The one figure that matters most. */
  readonly figure?: ReactNode;
  readonly facts?: readonly { readonly name: string; readonly value: ReactNode }[];
  readonly children?: ReactNode;
  /** Where it leads, at its foot. */
  readonly action?: ReactNode;
}

/** The details of what is picked in a chart. */
export function ChartPanel({
  label,
  title,
  look,
  steps,
  figure,
  facts = [],
  children,
  action,
}: ChartPanelProps): ReactNode {
  return (
    <aside className="chart-panel" aria-label={label}>
      <div className="chart-panel-head">
        <h3>
          {look && <ChartSwatch look={look} />}
          {title}
        </h3>
        {steps && <PanelSteps {...steps} />}
      </div>
      <div className="chart-panel-body" aria-live="polite">
        {figure !== undefined && <p className="chart-panel-figure">{figure}</p>}
        {facts.length > 0 && (
          <dl>
            {facts.map(({ name, value }) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {children}
      </div>
      {action !== undefined && <div>{action}</div>}
    </aside>
  );
}

function PanelSteps({
  index,
  count,
  earlierLabel,
  laterLabel,
  onPick,
}: ChartPanelSteps): ReactNode {
  return (
    <span className="chart-panel-steps">
      {index + 1} of {count}
      <IconButton
        size="sm"
        variant="ghost"
        icon={<Icon name="chevron-left" size={16} />}
        label={earlierLabel}
        disabled={index === 0}
        onClick={() => onPick(index - 1)}
      />
      <IconButton
        size="sm"
        variant="ghost"
        icon={<Icon name="chevron-right" size={16} />}
        label={laterLabel}
        disabled={index === count - 1}
        onClick={() => onPick(index + 1)}
      />
    </span>
  );
}
