import { chartLookClass } from "@the-office/ui";
import { Fragment, type ReactNode } from "react";
import { clockOf, sameDay, weekdayOf } from "../../shell/time.ts";
import {
  KIND_LOOKS,
  KIND_NAMES,
  stretchLengthWords,
  whereWords,
  type ShownStretch,
} from "./task-timeline-words.ts";

const LEAST_ROW_PX = 48;
const TEN_MINUTES_MS = 10 * 60_000;

/**
 * On a phone, in the lanes' place: the stretches in order under their days, a longer one taller,
 * with the details of the one pressed under it.
 */
export function TimelineList({
  stretches,
  open,
  onOpen,
  isDimmed,
  details,
}: {
  readonly stretches: readonly ShownStretch[];
  /** The one whose details show, by its place. */
  readonly open: number | undefined;
  readonly onOpen: (index: number | undefined) => void;
  readonly isDimmed: (stretch: ShownStretch) => boolean;
  /** The open one's. */
  readonly details: ReactNode;
}): ReactNode {
  return (
    <ol className="timeline-list" aria-label="Stretches">
      {stretches.map((stretch, index) => {
        const before = stretches[index - 1];
        const isOpen = index === open;
        return (
          <Fragment key={stretch.id}>
            {(before === undefined || !sameDay(before.from, stretch.from)) && (
              <li className="timeline-list-day">{weekdayOf(stretch.from)}</li>
            )}
            <li>
              <button
                type="button"
                className={isDimmed(stretch) ? "dimmed" : undefined}
                style={{ minHeight: rowHeightPx(stretch) }}
                aria-expanded={isOpen}
                onClick={() => onOpen(isOpen ? undefined : index)}
              >
                <span className="timeline-list-at">{clockOf(stretch.from)}</span>
                <span
                  className={`timeline-list-pillar ${chartLookClass(KIND_LOOKS[stretch.kind])}`}
                  aria-hidden="true"
                />
                <span className="timeline-list-what">
                  {KIND_NAMES[stretch.kind]}
                  <small>{(stretch.round ?? 1) > 1 ? whereWords(stretch) : stretch.place}</small>
                </span>
                <span className="timeline-list-length">{stretchLengthWords(stretch)}</span>
              </button>
              {isOpen && details}
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}

/** Taller the longer it was, by its order of magnitude, so a night doesn't fill the screen. */
function rowHeightPx({ length }: ShownStretch): number {
  return Math.max(LEAST_ROW_PX, Math.round(30 + 15 * Math.log2(1 + length / TEN_MINUTES_MS)));
}
