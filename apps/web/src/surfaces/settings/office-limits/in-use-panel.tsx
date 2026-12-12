import type { ReactNode } from "react";
import { fillOf, nearLimit } from "./use-meter.tsx";

/**
 * Beside a tab's cards (above them on a narrower page): what they limit, as it stands now. `label`
 * names it for a screen reader, `title` heads it.
 */
export function InUsePanel({
  label,
  title,
  note,
  children,
}: {
  readonly label: string;
  readonly title: string;
  readonly note?: ReactNode;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <aside className="limits-now" aria-label={label}>
      <h4 className="limits-now-title">{title}</h4>
      {children}
      {note !== undefined && <p className="limits-now-note">{note}</p>}
    </aside>
  );
}

/** One figure of the panel: "2 of 3", its bar (amber from 80%), and a line under it. */
export function NowLine({
  label,
  used,
  limit,
  sub,
}: {
  readonly label: string;
  readonly used: number | undefined;
  readonly limit: number | undefined;
  readonly sub: string;
}): ReactNode {
  const known = used !== undefined && limit !== undefined;
  return (
    <div className="limits-now-line" data-near={(known && nearLimit(used, limit)) || undefined}>
      <span>{label}</span>
      <span className="limits-now-figure">
        {known ? (
          <>
            {used} <small>of {limit}</small>
          </>
        ) : (
          "–"
        )}
      </span>
      <span className="limits-now-bar" aria-hidden="true">
        {known && <i style={{ width: `${fillOf(used, limit)}%` }} />}
      </span>
      <span className="limits-now-sub">{sub}</span>
    </div>
  );
}

/** A figure of the panel against no limit, such as this computer's cores, with what it is. */
export function NowFigure({
  label,
  figure,
  detail,
}: {
  readonly label: string;
  readonly figure: ReactNode;
  readonly detail?: string;
}): ReactNode {
  return (
    <div className="limits-now-line">
      <span>{label}</span>
      <span className="limits-now-figure">
        {figure}
        {detail !== undefined && <small> {detail}</small>}
      </span>
    </div>
  );
}
