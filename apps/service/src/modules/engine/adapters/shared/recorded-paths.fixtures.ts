import { sep } from "node:path";

/*
 * A recording names each place by its placeholder (`<folder>`, `<home>`, …) and the path inside it
 * with `/`, whichever system made it, so a recording made on Linux replays on Windows and back.
 * Both turn the separators of the path after a place's placeholder, in a text spelling this
 * system's separator as `separator`: `sep` itself, or `\\` inside a JSON text on Windows.
 */

/** The text with each path inside a place written with `/`, as a recording keeps it. */
export function withRecordedSeparators(
  text: string,
  places: readonly string[],
  separator: string = sep,
): string {
  return separator === "/" ? text : withPathSeparators(text, places, separator, "/");
}

/** The recorded text with each path inside a place written with this system's separator. */
export function withSystemSeparators(
  text: string,
  places: readonly string[],
  separator: string = sep,
): string {
  return separator === "/" ? text : withPathSeparators(text, places, "/", separator);
}

function withPathSeparators(
  text: string,
  places: readonly string[],
  from: string,
  to: string,
): string {
  // A name in the path ends at a separator of either kind, a quote or a space, so a JSON text's
  // escapes (`\n`, `\"`) end it too.
  const name = String.raw`[^\\/"'\s]+`;
  const path = new RegExp(`(${places.map(escaped).join("|")})((?:${escaped(from)}${name})+)`, "g");
  return text.replace(
    path,
    (_match, place: string, rest: string) => `${place}${rest.replaceAll(from, to)}`,
  );
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
