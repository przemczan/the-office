import { useNavigate, useSearch } from "@tanstack/react-router";
import type { ArchiveStateFilter } from "@the-office/contracts";
import { useEffect } from "react";
import type { ArchiveAsked } from "../../api/work.ts";
import { pageCountOf, type ArchivedSearch } from "./archive-words.ts";

/** The address of Work › Archived as one archive keeps it: its search, state filter and page. */
export interface ArchiveAddress {
  /** What the address asks of the service, each at its default when left out. */
  readonly asked: Omit<ArchiveAsked, "projects">;
  /** The search and state as the address keeps them, without the page. */
  readonly filters: Pick<ArchivedSearch, "query" | "state">;
  readonly hasFilters: boolean;
  readonly showSearch: (query: string) => void;
  readonly showState: (state: ArchiveStateFilter) => void;
  readonly showPage: (page: number) => void;
  readonly clear: () => void;
}

/**
 * Reads and writes the archive's search, state and page in the address, each change replacing the
 * entry; a change of search or state returns to page 1.
 */
export function useArchiveAddress(kind: ArchivedSearch["kind"]): ArchiveAddress {
  const search = useSearch({ from: "/work/archived" });
  const navigate = useNavigate();
  const filters = filtersOf(search);
  const asked: ArchiveAddress["asked"] = {
    query: search.query ?? "",
    state: search.state ?? "all",
    page: search.page ?? 1,
  };
  const change = (next: Omit<ArchivedSearch, "kind">): void =>
    void navigate({
      to: "/work/archived",
      search: ({ query: _query, state: _state, page: _page, ...previous }) => ({
        ...previous,
        kind,
        ...next,
      }),
      replace: true,
    });
  return {
    asked,
    filters,
    hasFilters: filters.query !== undefined || filters.state !== undefined,
    showSearch: (query) => change({ ...filters, query: query.trim() === "" ? undefined : query }),
    showState: (state) => change({ ...filters, state: state === "all" ? undefined : state }),
    showPage: (page) => change({ ...filters, ...(page > 1 && { page }) }),
    clear: () => change({}),
  };
}

/** A Restore can empty the last page: shows the one before it when the page asked is past the last. */
export function useShowLastPageWhenPast(
  address: ArchiveAddress,
  read: { readonly total: number; readonly pageSize: number } | undefined,
): void {
  const lastPage = read && pageCountOf(read.total, read.pageSize);
  useEffect(() => {
    if (lastPage !== undefined && address.asked.page > lastPage) address.showPage(lastPage);
  });
}

function filtersOf({ query, state }: ArchivedSearch): Pick<ArchivedSearch, "query" | "state"> {
  return { ...(query !== undefined && { query }), ...(state !== undefined && { state }) };
}
