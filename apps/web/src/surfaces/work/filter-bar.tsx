import {
  TASK_KINDS,
  type BoardFilters,
  type Initiative,
  type Priority,
} from "@the-office/contracts";
import { Button, Icon, SearchableSelect, Sheet, Switch, usePhone } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { KindGlyph, PriorityGlyph } from "../../shell/work/task-state-badge.tsx";
import { counted } from "../../shell/pipelines/pipeline-words.ts";
import { KIND_NAMES, PRIORITY_NAMES } from "../../shell/work/work-words.ts";
import { hasBoardFilters, sameBoardFilters, withBoardFilter } from "./board-filters.ts";
import { SavedViewsRow } from "./saved-views.tsx";
import { SearchBox } from "./search-box.tsx";

const PRIORITIES: readonly Priority[] = ["high", "normal", "low"];

/** Fold all and Unfold all, offered while more than one group shows and none is picked. */
export interface GroupsFolding {
  /** Every group shown is folded, so the button unfolds them. */
  readonly allFolded: boolean;
  readonly onFoldAll: (open: boolean) => void;
}

/**
 * The board's filters (prototypes/app/work.js `filterBar`): search, priority, Kind, Initiative, Blocked,
 * and the Saved views of them; then Import issues… (docs/design/issues-as-tasks.html), and apart,
 * Group by Initiative, which lays the board out and narrows nothing.
 */
export function FilterBar({
  filters,
  initiatives,
  onChange,
  grouped,
  onGroupedChange,
  folding,
  onImportIssues,
  countMatching,
}: {
  readonly filters: BoardFilters;
  readonly initiatives: readonly Initiative[];
  /** Sets the filters; with `grouped`, Group by Initiative too, in the same change of the address. */
  readonly onChange: (filters: BoardFilters, grouped?: boolean) => void;
  readonly grouped: boolean;
  readonly onGroupedChange: (grouped: boolean) => void;
  /** Undefined while Fold all isn't offered. */
  readonly folding: GroupsFolding | undefined;
  /** Opens Import issues; undefined while no Project shown is on GitHub, and it doesn't show. */
  readonly onImportIssues?: () => void;
  /** How many Tasks `filters` leave on the board, for a phone's Filters sheet. */
  readonly countMatching: (filters: BoardFilters) => number;
}): ReactNode {
  const phone = usePhone();
  const [sheetOpen, setSheetOpen] = useState(false);
  const search = (
    <SearchBox
      query={filters.query ?? ""}
      label="Search Tasks"
      placeholder="Search Tasks, Plans and Definitions of Done"
      onChange={(query) => onChange(withBoardFilter(filters, "query", query))}
    />
  );
  const importIssues = onImportIssues && <ImportIssuesButton onImportIssues={onImportIssues} />;
  if (phone) {
    const set = filtersSet(filters);
    return (
      <div className="board-filters" role="search" aria-label="Filter the board">
        <div className="board-filters-row board-filters-phone">
          {search}
          <Button
            size="sm"
            variant="secondary"
            iconLeft={<Icon name="sliders-horizontal" size={13} />}
            onClick={() => setSheetOpen(true)}
          >
            Filters
            {set > 0 && <b className="board-filters-badge">{set}</b>}
          </Button>
        </div>
        <SavedViewsRow filters={filters} onChange={onChange} placement="page" />
        {sheetOpen && (
          <FiltersSheet
            filters={filters}
            initiatives={initiatives}
            grouped={grouped}
            folding={folding}
            importIssues={importIssues}
            countMatching={countMatching}
            onApply={onChange}
            onClosed={() => setSheetOpen(false)}
          />
        )}
      </div>
    );
  }
  return (
    <div className="board-filters" role="search" aria-label="Filter the board">
      <div className="board-filters-row">
        {search}
        <FilterChoices filters={filters} initiatives={initiatives} onChange={onChange} />
        {hasBoardFilters(filters) && (
          <Button size="sm" variant="ghost" onClick={() => onChange({})}>
            Clear
          </Button>
        )}
        {importIssues}
        <Layout grouped={grouped} onGroupedChange={onGroupedChange} folding={folding} />
      </div>
      <SavedViewsRow filters={filters} onChange={onChange} placement="page" />
    </div>
  );
}

/**
 * A phone's Filters sheet. Its choices (the filters and Group by Initiative) are a draft, applied in
 * one change of the address as it closes, by Done, its X, a press outside or Back: while it is open
 * the address stays, so the page's own history entry, which Back returns to, gets the choices.
 */
function FiltersSheet({
  filters,
  initiatives,
  grouped,
  folding,
  importIssues,
  countMatching,
  onApply,
  onClosed,
}: {
  readonly filters: BoardFilters;
  readonly initiatives: readonly Initiative[];
  readonly grouped: boolean;
  readonly folding: GroupsFolding | undefined;
  readonly importIssues: ReactNode;
  readonly countMatching: (filters: BoardFilters) => number;
  readonly onApply: (filters: BoardFilters, grouped?: boolean) => void;
  readonly onClosed: () => void;
}): ReactNode {
  const [chosen, setChosen] = useState(filters);
  const [chosenGrouped, setChosenGrouped] = useState(grouped);
  const apply = (): void => {
    onClosed();
    const groupingChanged = chosenGrouped !== grouped;
    if (groupingChanged || !sameBoardFilters(chosen, filters)) {
      onApply(chosen, groupingChanged ? chosenGrouped : undefined);
    }
  };
  return (
    <Sheet
      open
      title="Filter the board"
      description={`${counted(countMatching(chosen), "Task", "Tasks")} match`}
      onClose={apply}
    >
      {(close) => (
        <div className="board-filters-sheet">
          <FilterChoices filters={chosen} initiatives={initiatives} onChange={setChosen} />
          <Layout
            grouped={chosenGrouped}
            onGroupedChange={setChosenGrouped}
            folding={chosenGrouped ? folding : undefined}
          />
          <SavedViewsRow filters={chosen} onChange={setChosen} placement="sheet" />
          {importIssues}
          <div className="board-filters-sheet-foot">
            <Button
              variant="ghost"
              disabled={!hasBoardFilters(chosen)}
              onClick={() => setChosen({})}
            >
              Clear
            </Button>
            <Button onClick={close}>Done</Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

/** Group by Initiative, which lays the board out and narrows nothing, and Fold all while offered. */
function Layout({
  grouped,
  onGroupedChange,
  folding,
}: {
  readonly grouped: boolean;
  readonly onGroupedChange: (grouped: boolean) => void;
  readonly folding: GroupsFolding | undefined;
}): ReactNode {
  return (
    <div className="board-layout" role="group" aria-label="Layout">
      <Switch size="sm" label="Group by Initiative" checked={grouped} onChange={onGroupedChange} />
      {folding && (
        <Button size="sm" variant="ghost" onClick={() => folding.onFoldAll(folding.allFolded)}>
          {folding.allFolded ? "Unfold all" : "Fold all"}
        </Button>
      )}
    </div>
  );
}

function ImportIssuesButton({
  onImportIssues,
}: {
  readonly onImportIssues: () => void;
}): ReactNode {
  return (
    <span className="board-import-issues">
      <Button
        size="sm"
        variant="secondary"
        iconLeft={<Icon name="github" size={13} />}
        onClick={onImportIssues}
      >
        Import issues…
      </Button>
    </span>
  );
}

/** How many filters other than the search are set. */
function filtersSet({ query: _query, ...others }: BoardFilters): number {
  return Object.values(others).filter((value) => value !== undefined).length;
}

/** Priority, Kind, Initiative and Blocked: what narrows the board, on the page and in the sheet. */
function FilterChoices({
  filters,
  initiatives,
  onChange,
}: {
  readonly filters: BoardFilters;
  readonly initiatives: readonly Initiative[];
  readonly onChange: (filters: BoardFilters) => void;
}): ReactNode {
  return (
    <>
      <div className="board-filters-group" role="group" aria-label="Priority">
        {PRIORITIES.map((priority) => (
          <FilterChip
            key={priority}
            on={filters.priority === priority}
            onClick={() =>
              onChange(
                withBoardFilter(
                  filters,
                  "priority",
                  filters.priority === priority ? undefined : priority,
                ),
              )
            }
          >
            <PriorityGlyph priority={priority} size={13} />
            {PRIORITY_NAMES[priority]}
          </FilterChip>
        ))}
      </div>
      <div className="board-filters-group" role="group" aria-label="Kind">
        {TASK_KINDS.map((kind) => (
          <FilterChip
            key={kind}
            on={filters.kind === kind}
            onClick={() =>
              onChange(withBoardFilter(filters, "kind", filters.kind === kind ? undefined : kind))
            }
          >
            <KindGlyph kind={kind} size={13} />
            {KIND_NAMES[kind]}
          </FilterChip>
        ))}
      </div>
      <div className="board-filter-initiative">
        <SearchableSelect
          label="Initiative"
          labelHidden
          size="sm"
          placeholder="Any Initiative"
          value={filters.initiative ?? ""}
          options={initiatives.map(({ id, name }) => ({ value: id, label: name }))}
          clearLabel="Clear the Initiative filter"
          noMatches="No Initiative matches"
          onChange={(initiative) => onChange(withBoardFilter(filters, "initiative", initiative))}
        />
      </div>
      <FilterChip
        on={filters.blocked === true}
        onClick={() =>
          onChange(withBoardFilter(filters, "blocked", filters.blocked ? undefined : true))
        }
      >
        <Icon name="lock" size={13} />
        Blocked
      </FilterChip>
    </>
  );
}

function FilterChip({
  on,
  onClick,
  children,
}: {
  readonly on: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <button type="button" className="board-filter-chip" aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  );
}
