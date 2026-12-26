import type { Author, Creator } from "../../domain/author.js";
import type { AuthorRow, CreatorRow } from "./work.schema.js";

/** A user's Author from before users existed names nobody until the first user claims it. */
export function authorOf(row: AuthorRow): Author {
  if (row.kind !== "user") return row;
  const proposedBy = "proposedBy" in row ? row.proposedBy : undefined;
  return { kind: "user", user: row.user ?? null, ...(proposedBy !== undefined && { proposedBy }) };
}

/** Who or what created a record, from its row: a tool, or an Author through `authorOf`. */
export function creatorOf(row: CreatorRow): Creator {
  return "tool" in row ? { kind: "tool", tool: row.tool, openedBy: row.openedBy } : authorOf(row);
}

/** A Creator as its row keeps it. */
export function toCreatorRow(creator: Creator): CreatorRow {
  return creator.kind === "tool"
    ? { kind: "user", tool: creator.tool, openedBy: creator.openedBy }
    : creator;
}
