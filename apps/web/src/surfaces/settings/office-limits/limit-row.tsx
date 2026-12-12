import { Card, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { SettingsCardTitle } from "../settings-card-parts.tsx";

/** In a card's head: the card saves each change as it is made, with no Save. */
export function SavesCaption(): ReactNode {
  return (
    <span className="limit-saves">
      <Icon name="zap" size={12} />
      Saves as you change it
    </span>
  );
}

/** A card of Office limits: its icon and title, that it saves as it changes, its rows, its foot. */
export function LimitCard({
  icon,
  title,
  foot,
  problems,
  children,
}: {
  readonly icon: string;
  readonly title: string;
  /** What a change does, under the rows. */
  readonly foot?: string;
  /** What couldn't be read or saved, under the foot. */
  readonly problems?: ReactNode;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <Card
      title={<SettingsCardTitle icon={icon}>{title}</SettingsCardTitle>}
      actions={<SavesCaption />}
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
