import type { ReactNode } from "react";
import { ChartSwatch, type ChartLook } from "./chart-look.tsx";

export interface ChartKeyItem {
  readonly id: string;
  readonly look: ChartLook;
  readonly name: string;
  readonly figure: string;
  /** Beside the figure, such as its share of the whole. */
  readonly aside?: string;
}

/**
 * A chart's legend that holds its totals: a button for each look. Pressing one picks it out of the
 * chart, pressing it again lets it go.
 */
export function ChartKey({
  label,
  items,
  picked,
  onPick,
}: {
  readonly label: string;
  readonly items: readonly ChartKeyItem[];
  readonly picked: string | undefined;
  readonly onPick: (id: string | undefined) => void;
}): ReactNode {
  return (
    <ul className="chart-key" aria-label={label}>
      {items.map(({ id, look, name, figure, aside }) => (
        <li key={id}>
          <button
            type="button"
            aria-pressed={id === picked}
            onClick={() => onPick(id === picked ? undefined : id)}
          >
            <ChartSwatch look={look} />
            <span className="chart-key-name">{name}</span>
            <strong>
              {figure} {aside !== undefined && <small>{aside}</small>}
            </strong>
          </button>
        </li>
      ))}
    </ul>
  );
}
