// Where stretches of time stand on an axis: to scale, but for those folded to a short width of their
// own. Pure, so the folding, the ticks and the midnights are tested without a screen.

const MINUTE_MS = 60_000;
const DAY_MINUTES = 1440;

/** A folded stretch's width, as a share of all that is drawn to scale. */
const FOLDED_SHARE = 0.15;
/** The least a folded stretch stands for, so it shows where little is drawn to scale. */
const FOLDED_LEAST_MS = 8 * MINUTE_MS;

/** The steps, in minutes, that ticks stand at within a day, each a whole part of it. */
const STEPS_WITHIN_A_DAY = [1, 2, 5, 10, 15, 30, 60, 120, 180, 360, 720] as const;

/** The least room between two ticks, a day's name being longer than a time. */
const TICK_ROOM_PX = 62;
const DAY_TICK_ROOM_PX = 92;
/** The least room a step of the axis takes, or a longer step is chosen. */
const STEP_ROOM_PX = 84;

/** A stretch of time, in milliseconds since the epoch. */
export interface TimeSpan {
  readonly from: number;
  readonly to: number;
}

export interface FoldableSpan extends TimeSpan {
  /** Whether it may be folded when it is long. */
  readonly foldable: boolean;
}

/** A piece of the axis, its place and width as shares of the whole, in per cent. */
export interface AxisPiece extends TimeSpan {
  readonly left: number;
  readonly width: number;
  readonly folded: boolean;
}

export interface TimeAxis {
  readonly pieces: readonly AxisPiece[];
  /** Where an instant stands, in per cent of the whole. */
  readonly placeOf: (at: number) => number;
}

export interface AxisTick {
  readonly at: number;
  readonly left: number;
  /** Whether it names a day, and not a time alone. */
  readonly namesDay: boolean;
}

/**
 * Lays spans, in order and none over another, on an axis. The gaps between them are pieces too.
 * With `foldsOver`, a foldable span or a gap longer than it is folded.
 */
export function layTimeAxis(
  spans: readonly FoldableSpan[],
  foldsOver: number | undefined,
): TimeAxis {
  const covered = withGaps(spans).map(({ from, to, foldable }) => ({
    from,
    to,
    folded: foldsOver !== undefined && foldable && to - from > foldsOver,
  }));
  const toScale = covered.reduce((sum, { from, to, folded }) => sum + (folded ? 0 : to - from), 0);
  const foldedWidth = Math.max(toScale * FOLDED_SHARE, FOLDED_LEAST_MS);
  const widthOf = ({ from, to, folded }: (typeof covered)[number]): number =>
    folded ? foldedWidth : to - from;
  const whole = covered.reduce((sum, piece) => sum + widthOf(piece), 0) || 1;
  let before = 0;
  const pieces = covered.map((piece): AxisPiece => {
    const width = widthOf(piece);
    const left = before;
    before += width;
    return { ...piece, left: (left / whole) * 100, width: (width / whole) * 100 };
  });
  return { pieces, placeOf: (at) => placeOn(pieces, at) };
}

function withGaps(spans: readonly FoldableSpan[]): FoldableSpan[] {
  return spans.flatMap((span, index) => {
    const before = spans[index - 1];
    return before !== undefined && before.to < span.from
      ? [{ from: before.to, to: span.from, foldable: true }, span]
      : [span];
  });
}

function placeOn(pieces: readonly AxisPiece[], at: number): number {
  const piece = pieces.find(({ to }) => at <= to) ?? pieces.at(-1);
  if (piece === undefined) return 0;
  const length = piece.to - piece.from;
  const within = length === 0 ? 0 : (at - piece.from) / length;
  return piece.left + Math.min(Math.max(within, 0), 1) * piece.width;
}

/** Each midnight, in the reader's time zone, that falls within the axis. */
export function midnightsOn({ pieces }: TimeAxis): number[] {
  const first = pieces[0]?.from;
  const last = pieces.at(-1)?.to;
  if (first === undefined || last === undefined) return [];
  const midnights: number[] = [];
  for (let day = 1; ; day += 1) {
    const at = instantOn(first, day, 0);
    if (at >= last) return midnights;
    midnights.push(at);
  }
}

/** The instants at a round step that leaves room, none within what is folded. */
export function roundTimesOn(axis: TimeAxis, widthPx: number): number[] {
  const first = axis.pieces[0]?.from;
  const last = axis.pieces.at(-1)?.to;
  if (first === undefined || last === undefined) return [];
  const step = stepThatFits(axis.pieces, widthPx);
  const everyDays = Math.max(1, step / DAY_MINUTES);
  const times: number[] = [];
  for (let day = 0; instantOn(first, day, 0) < last; day += everyDays) {
    for (let minute = 0; minute < DAY_MINUTES; minute += step) {
      const at = instantOn(first, day, minute);
      if (at > first && at < last && !isFoldedAt(axis.pieces, at)) times.push(at);
    }
  }
  // The hour a clock skips in spring names the same instants as the next.
  return [...new Set(times)];
}

/**
 * The ticks named on the axis, in order of what matters most: its start, where a folded stretch
 * lands on another day, its end, then the round times that still have room. While it goes on, its
 * end is the present, which the chart names itself, so what stands near it is left out.
 */
export function axisTicks(
  axis: TimeAxis,
  { widthPx, goesOn }: { readonly widthPx: number; readonly goesOn: boolean },
): AxisTick[] {
  const { pieces, placeOf } = axis;
  const first = pieces[0]?.from;
  const last = pieces.at(-1)?.to;
  if (first === undefined || last === undefined) return [];
  const manyDays = !onSameDay(first, last);
  const ticks: AxisTick[] = [];
  const add = (at: number, namesDay: boolean): void => {
    const left = placeOf(at);
    const room = (other: number): number => (Math.abs(other - left) * widthPx) / 100;
    const crowded = ticks.some(
      (tick) => room(tick.left) < (namesDay || tick.namesDay ? DAY_TICK_ROOM_PX : TICK_ROOM_PX),
    );
    if (!crowded && !(goesOn && room(100) < DAY_TICK_ROOM_PX)) ticks.push({ at, left, namesDay });
  };
  // The start is named however short the axis is.
  ticks.push({ at: first, left: 0, namesDay: manyDays });
  for (const { from, to, folded } of pieces) {
    if (folded && to < last && !onSameDay(from, to)) add(to, true);
  }
  if (!goesOn) add(last, false);
  for (const at of roundTimesOn(axis, widthPx)) add(at, isMidnight(at));
  return ticks.toSorted((one, other) => one.left - other.left);
}

function stepThatFits(pieces: readonly AxisPiece[], widthPx: number): number {
  const minutes = pieces.reduce(
    (sum, { from, to, folded }) => sum + (folded ? 0 : (to - from) / MINUTE_MS),
    0,
  );
  const openShare = pieces.reduce((sum, { width, folded }) => sum + (folded ? 0 : width), 0) / 100;
  const pxPerMinute = (widthPx * openShare) / Math.max(minutes, 1);
  const fits = (step: number): boolean => step * pxPerMinute >= STEP_ROOM_PX;
  return (
    STEPS_WITHIN_A_DAY.find(fits) ??
    DAY_MINUTES * Math.max(1, Math.ceil(STEP_ROOM_PX / (DAY_MINUTES * pxPerMinute || 1)))
  );
}

function isFoldedAt(pieces: readonly AxisPiece[], at: number): boolean {
  return pieces.some(({ from, to, folded }) => folded && at >= from && at <= to);
}

/** `minute` minutes past midnight, `day` days after `start`'s, as the reader's clock counts them. */
function instantOn(start: number, day: number, minute: number): number {
  const date = new Date(start);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + day, 0, minute).getTime();
}

function isMidnight(at: number): boolean {
  return instantOn(at, 0, 0) === at;
}

export function onSameDay(one: number, other: number): boolean {
  return new Date(one).toDateString() === new Date(other).toDateString();
}
