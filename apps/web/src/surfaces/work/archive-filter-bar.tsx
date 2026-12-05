import type { ArchiveStateFilter } from "@the-office/contracts";
import { Button } from "@the-office/ui";
import type { ReactNode } from "react";
import { SearchBox } from "./search-box.tsx";
import type { ArchiveAddress } from "./use-archive-address.ts";

const STATE_FILTERS: readonly { readonly value: ArchiveStateFilter; readonly label: string }[] = [
  { value: "all", label: "All" },
  { value: "done", label: "Done" },
  { value: "dropped", label: "Dropped" },
];

/** What the filter bar says of the archive it filters: the landmark and the search box. */
export interface ArchiveFilterWords {
  readonly landmark: string;
  readonly searchLabel: string;
  readonly placeholder: string;
}

/**
 * The filter bar of an archive: the search, the All / Done / Dropped chips with how many each
 * leaves, and Clear while a search or state is set.
 */
export function ArchiveFilterBar({
  words,
  address,
  counts,
}: {
  readonly words: ArchiveFilterWords;
  readonly address: ArchiveAddress;
  readonly counts: { readonly done: number; readonly dropped: number };
}): ReactNode {
  const countOf = (filter: ArchiveStateFilter): number =>
    filter === "all" ? counts.done + counts.dropped : counts[filter];
  return (
    <div className="board-filters" role="search" aria-label={words.landmark}>
      <div className="board-filters-row">
        <SearchBox
          query={address.asked.query}
          label={words.searchLabel}
          placeholder={words.placeholder}
          onChange={address.showSearch}
        />
        <div className="board-filters-group" role="group" aria-label="State">
          {STATE_FILTERS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              className="board-filter-chip"
              aria-pressed={address.asked.state === value}
              onClick={() => address.showState(value)}
            >
              {label}
              <span className="board-filter-chip-count">
                {countOf(value).toLocaleString("en-US")}
              </span>
            </button>
          ))}
        </div>
        {address.hasFilters && (
          <Button size="sm" variant="ghost" onClick={address.clear}>
            Clear
          </Button>
        )}
      </div>
    </div>
  );
}
