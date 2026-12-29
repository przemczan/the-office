import { Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { RefusalAlert } from "./refusal-alert.tsx";

/** A card's title: its icon, then its name. */
export function CardTitle({
  icon,
  children,
}: {
  readonly icon: string;
  readonly children: string;
}): ReactNode {
  return (
    <span className="card-title">
      <Icon name={icon} size={15} strokeWidth={1.6} />
      {children}
    </span>
  );
}

/** In a card's head: the card saves each change as it is made, with no Save. */
export function SavesCaption(): ReactNode {
  return (
    <span className="card-saves">
      <Icon name="zap" size={12} />
      Saves as you change it
    </span>
  );
}

/** What went wrong reading or saving what a card shows, in that card. */
export function CardProblem({
  title,
  error,
}: {
  readonly title: string;
  readonly error: Error | null;
}): ReactNode {
  return (
    error && (
      <div className="card-problem">
        <RefusalAlert title={title} error={error} />
      </div>
    )
  );
}
