const LOCALE = "en";
const COMPACT_FROM = 10_000;
/** Past these, a number written out is only a row of zeros. */
const SCIENTIFIC_FROM = 1e15;
const SCIENTIFIC_UNDER = 1e-4;

const percents = new Intl.NumberFormat(LOCALE, { style: "percent", maximumFractionDigits: 1 });
const LEAST_PERCENT = 0.001;

/** A value as the table and the tooltips give it. */
export function figureWords(value: number): string {
  return numberWords(value, isBeyondWriting(value) ? "scientific" : "standard", 15);
}

/** A value as short as it goes on the chart itself. */
export function shortFigureWords(value: number): string {
  return numberWords(value, shortNotation(value), 4);
}

/** The words of an axis's ticks, with as many digits as tell its steps apart. */
export function tickWords(ticks: readonly number[]): string[] {
  const furthest = Math.max(...ticks.map(Math.abs));
  const step = ticks[1]! - ticks[0]!;
  const digits = Math.min(15, Math.ceil(Math.log10(furthest / step)) + 2);
  return ticks.map((tick) => numberWords(tick, shortNotation(furthest), digits));
}

/** A share of a whole; one too small to round to anything still shows that it is there. */
export function percentWords(part: number, whole: number): string {
  if (part === 0 || whole === 0) return percents.format(0);
  const share = part / whole;
  return share < LEAST_PERCENT ? `<${percents.format(LEAST_PERCENT)}` : percents.format(share);
}

type Notation = "standard" | "compact" | "scientific";

function numberWords(value: number, notation: Notation, digits: number): string {
  return new Intl.NumberFormat(LOCALE, {
    notation: value === 0 ? "standard" : notation,
    maximumSignificantDigits: digits,
    signDisplay: "negative",
  }).format(value);
}

function shortNotation(value: number): Notation {
  if (isBeyondWriting(value)) return "scientific";
  return Math.abs(value) >= COMPACT_FROM ? "compact" : "standard";
}

function isBeyondWriting(value: number): boolean {
  const size = Math.abs(value);
  return size >= SCIENTIFIC_FROM || (size > 0 && size < SCIENTIFIC_UNDER);
}
