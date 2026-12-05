import { archiveStateFilterSchema, type ArchiveStateFilter } from "@the-office/contracts";

/**
 * The Archived section's address: which archive it shows (`?kind=initiatives`, Tasks without), and
 * that archive's search, Done / Dropped filter and page, each left out at its default.
 */
export interface ArchivedSearch {
  readonly kind?: "initiatives";
  readonly query?: string;
  readonly state?: Exclude<ArchiveStateFilter, "all">;
  readonly page?: number;
}

export function archivedSearchOf(search: Record<string, unknown>): ArchivedSearch {
  const { kind, query, state } = search;
  const stateFound = archiveStateFilterSchema.safeParse(state);
  const page = pageOf(search);
  return {
    ...(kind === "initiatives" && { kind }),
    ...(typeof query === "string" && query.trim() !== "" && { query }),
    ...(stateFound.success && stateFound.data !== "all" && { state: stateFound.data }),
    ...(page !== undefined && { page }),
  };
}

/** The address's `page` when it names a page after the first; undefined for any other value. */
export function pageOf({ page }: { readonly page?: unknown }): number | undefined {
  const number = typeof page === "string" ? Number(page) : page;
  return typeof number === "number" && Number.isInteger(number) && number > 1 ? number : undefined;
}

/**
 * The line a run of archived Tasks or Initiatives sits under: the month it ended in, "November
 * 2026", or where nothing dates the end.
 */
export function monthLineWords(endedAt: string | null): string {
  if (endedAt === null) return "Ended before its end was kept";
  return MONTH.format(new Date(endedAt));
}

const MONTH = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" });

/**
 * Why an archive's table is empty: nothing archived yet, nothing matching, or none in the Projects
 * shown. `noun` is what it holds ("Task"), `menu` where Archive is found on its card.
 */
export function archiveEmptyWords({
  noun,
  menu,
  counts,
  query,
  everyProject,
  archivePeriod,
}: {
  readonly noun: string;
  readonly menu: string;
  readonly counts: { readonly done: number; readonly dropped: number };
  readonly query: string | undefined;
  readonly everyProject: boolean;
  readonly archivePeriod: number | undefined;
}): string {
  if (query !== undefined) return `No archived ${noun} matches “${query.trim()}”.`;
  if (counts.done + counts.dropped > 0) return "None matches the filters.";
  if (!everyProject) return "None in the Projects shown.";
  const after =
    archivePeriod === undefined
      ? "once its Archive period has passed"
      : `${archivePeriod} ${archivePeriod === 1 ? "day" : "days"} after it ended`;
  return `No archived ${noun}s. A Done or Dropped ${noun} comes here ${after}, or by Archive in ${menu}.`;
}

/** How many pages `total` records fill, one at least. */
export function pageCountOf(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}
