import { Card } from "@the-office/ui";
import type { ReactNode } from "react";
import { CardTitle, SavesCaption } from "../../../shell/card-parts.tsx";

/**
 * A card of Office limits: its icon and title, a badge when it has one, that it saves as it
 * changes, its rows, its foot.
 */
export function LimitCard({
  icon,
  title,
  badge,
  foot,
  problems,
  children,
}: {
  readonly icon: string;
  readonly title: string;
  /** How what the card is about stands, in its head. */
  readonly badge?: ReactNode;
  /** What a change does, under the rows. */
  readonly foot?: string;
  /** What couldn't be read or saved, under the foot. */
  readonly problems?: ReactNode;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <Card
      title={<CardTitle icon={icon}>{title}</CardTitle>}
      actions={
        <span className="limit-card-head">
          {badge}
          <SavesCaption />
        </span>
      }
    >
      <div className="limit-rows">{children}</div>
      {foot !== undefined && <p className="limit-card-foot">{foot}</p>}
      {problems}
    </Card>
  );
}

/**
 * One limit: its title (with how much of it is in use, where counted), its notes, and its control
 * on the right; under it on a phone.
 */
export function LimitRow({
  title,
  notes = [],
  use,
  children,
}: {
  readonly title: string;
  readonly notes?: readonly string[];
  readonly use?: ReactNode;
  readonly children?: ReactNode;
}): ReactNode {
  return (
    <div className="limit-row">
      <div className="limit-row-words">
        <div className="limit-row-title">
          <b>{title}</b>
          {use}
        </div>
        {notes.map((note) => (
          <p key={note} className="limit-row-note">
            {note}
          </p>
        ))}
      </div>
      <div className="limit-row-control">{children}</div>
    </div>
  );
}
