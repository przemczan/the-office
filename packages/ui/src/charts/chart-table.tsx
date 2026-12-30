import type { ReactNode } from "react";

export interface ChartTableProps {
  readonly label: string;
  /** The first heads the rows' names. */
  readonly columns: readonly string[];
  readonly rows: readonly { readonly name: string; readonly figures: readonly string[] }[];
}

/** A chart's figures as a table, which scrolls sideways in its own box and keeps its headers. */
export function ChartTable({ label, columns, rows }: ChartTableProps): ReactNode {
  return (
    // A box that scrolls has to be a focus stop for the arrow keys to scroll it.
    <div className="chart-table" role="region" aria-label={label} tabIndex={0}>
      <table>
        <thead>
          <tr>
            {columns.map((column, index) => (
              <th key={index} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ name, figures }, index) => (
            <tr key={index}>
              <th scope="row">{name}</th>
              {figures.map((figure, column) => (
                <td key={column}>{figure}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
