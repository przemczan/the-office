// The listing's selection (spec screens/files-spaces.md, "Selecting"): the rows picked, by id, and
// the one pressed last, from which a Shift-press picks or clears a run.

export interface Selection {
  readonly picked: ReadonlySet<string>;
  /** The row pressed last, where a Shift-press's run starts; null before any. */
  readonly anchor: string | null;
}

export const NO_SELECTION: Selection = { picked: new Set(), anchor: null };

/** Whether nothing, some or every row of `order` is picked: the head's box. */
export type SelectionState = "none" | "some" | "all";

/** A press on a row's box, or a Ctrl- or Cmd-press on the row: picks it or clears it. */
export function toggled(selection: Selection, id: string): Selection {
  const picked = new Set(selection.picked);
  if (picked.has(id)) picked.delete(id);
  else picked.add(id);
  return { picked, anchor: id };
}

/**
 * A Shift-press: the run from the row pressed last to this one, in the listing's `order`, takes the
 * state this row takes, picked or cleared. With no row pressed before, or one no longer listed, it
 * is a plain press.
 */
export function rangeToggled(
  selection: Selection,
  order: readonly string[],
  id: string,
): Selection {
  const from = selection.anchor === null ? -1 : order.indexOf(selection.anchor);
  const to = order.indexOf(id);
  if (from === -1 || to === -1) return toggled(selection, id);
  const pick = !selection.picked.has(id);
  const picked = new Set(selection.picked);
  for (const runId of order.slice(Math.min(from, to), Math.max(from, to) + 1)) {
    if (pick) picked.add(runId);
    else picked.delete(runId);
  }
  return { picked, anchor: id };
}

/** The head's box: every row picked, or none once all are. */
export function allToggled(selection: Selection, order: readonly string[]): Selection {
  if (selectionState(selection, order) === "all") return NO_SELECTION;
  return { picked: new Set(order), anchor: selection.anchor };
}

export function selectionState(selection: Selection, order: readonly string[]): SelectionState {
  const count = order.filter((id) => selection.picked.has(id)).length;
  if (count === 0) return "none";
  return count === order.length ? "all" : "some";
}

/** The selection less the rows no longer listed, as after a move or a delete. */
export function keptListed(selection: Selection, order: readonly string[]): Selection {
  const listed = new Set(order);
  if ([...selection.picked].every((id) => listed.has(id))) return selection;
  const picked = new Set([...selection.picked].filter((id) => listed.has(id)));
  const anchor =
    selection.anchor !== null && listed.has(selection.anchor) ? selection.anchor : null;
  return { picked, anchor };
}

/** The picked rows, in the listing's order. */
export function pickedInOrder<Row extends { readonly id: string }>(
  selection: Selection,
  rows: readonly Row[],
): Row[] {
  return rows.filter((row) => selection.picked.has(row.id));
}
