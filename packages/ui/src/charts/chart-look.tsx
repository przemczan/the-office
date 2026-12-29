import type { ReactNode } from "react";

/**
 * How a chart fills what it draws: by pattern as well as colour, so two are told apart without the
 * colour. Which one stands for what is the chart's own.
 */
export type ChartLook =
  "solid" | "striped" | "footed" | "upright" | "dashed" | "level" | "hatched" | "dotted";

/** The class that fills an element with a look. */
export function chartLookClass(look: ChartLook): string {
  return `chart-look-${look}`;
}

/** A look beside the words that name it. */
export function ChartSwatch({ look }: { readonly look: ChartLook }): ReactNode {
  return <span className={`chart-swatch ${chartLookClass(look)}`} aria-hidden="true" />;
}

export interface ChartStripPart {
  readonly id: string;
  readonly look: ChartLook;
  readonly size: number;
}

/** One thin bar to scale, its parts one after another. The words beside it say what it shows. */
export function ChartStrip({ parts }: { readonly parts: readonly ChartStripPart[] }): ReactNode {
  return (
    <div className="chart-strip" aria-hidden="true">
      {parts.map(({ id, look, size }) => (
        <span key={id} className={chartLookClass(look)} style={{ flex: `${size} 0 0` }} />
      ))}
    </div>
  );
}
