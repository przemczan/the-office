/** What a character of a chart's small words takes across, on the wide side. */
const CHARACTER_PX = 7;
const LABEL_GAP_PX = 8;
/** Under this, a label cut short says too little, so fewer labels stand instead. A date fits it. */
const LABEL_LEAST_PX = 74;
/** The same where every label stands, as each has two lines: naming every bar comes first. */
const LABEL_LEAST_ON_TWO_LINES_PX = 44;

export interface PlacedLabel {
  readonly index: number;
  readonly left: number;
  readonly width: number;
}

export interface PlacedLabels {
  readonly labels: readonly PlacedLabel[];
  /** Whether every label stands, so a long one may take a second line. */
  readonly all: boolean;
}

export function roomFor(words: string): number {
  return Math.ceil(words.length * CHARACTER_PX);
}

/**
 * The labels under an axis of even slots, each centred on its slot: all of them where their words
 * fit or have a fair room, else every second, third and so on, none over another or past the axis.
 */
export function placeLabels(labels: readonly string[], slot: number): PlacedLabels {
  const axis = slot * labels.length;
  const every = labelEvery(labels, slot);
  const room = labelRoom(every, slot);
  const placed = labels.flatMap((label, index) => {
    if (index % every !== 0) return [];
    const width = Math.min(every === 1 ? room : roomFor(label), room, axis);
    const centred = (index + 0.5) * slot - width / 2;
    return [{ index, width, left: Math.max(0, Math.min(centred, axis - width)) }];
  });
  return { labels: placed, all: every === 1 };
}

function labelEvery(labels: readonly string[], slot: number): number {
  // Where all stand, a label takes a second line between its words.
  const words = labels.flatMap((label) => label.split(" "));
  if (leastRoom(words, LABEL_LEAST_ON_TWO_LINES_PX) <= labelRoom(1, slot)) return 1;
  let every = 2;
  while (every < labels.length && labelRoom(every, slot) < leastRoom(labels, LABEL_LEAST_PX))
    every += 1;
  return every;
}

/** What the longest of them needs, or what says enough of it. */
function leastRoom(words: readonly string[], enough: number): number {
  return Math.min(enough, Math.max(...words.map(roomFor)));
}

/** What each label may take when only every so many stand. */
function labelRoom(every: number, slot: number): number {
  if (every === 1) return Math.max(1, slot - LABEL_GAP_PX / 2);
  // One pushed in from the axis's end comes nearer to its neighbour, so each gives up a little.
  return Math.max(1, Math.min(every * slot, ((2 * every + 1) * slot) / 3) - LABEL_GAP_PX);
}
