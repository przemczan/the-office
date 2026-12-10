import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import type { FilesSpace, FilesSpaceSearchHit } from "@the-office/contracts";
import { Icon, Input, Select } from "@the-office/ui";
import { useEffect, useState, type ReactNode } from "react";
import { filesSpaceQueries } from "../../api/files.ts";
import { folderSearchOf } from "./files-spaces-search.ts";
import {
  FIND_BY_NAME,
  FIND_SCOPE,
  IN_ALL_FILES_SPACES,
  inFilesSpaceWords,
} from "./files-spaces-words.ts";

// Find by name, the folder bar's search (spec screens/files-spaces.md, "Search"): the field's words
// are the address's `q`, and `all=1` while it finds in every Files space.

/** How long typing rests before the name is looked for. */
export const FIND_BY_NAME_PAUSE_MS = 250;

const IN_THIS_ONE = "this";
const IN_ALL = "all";

export interface FindByName {
  /** The field's words, as typed. */
  readonly text: string;
  readonly all: boolean;
  /** Whether the matches stand in place of the listing: while the field holds words. */
  readonly finding: boolean;
  /** The name looked for, once typing rests; "" for none. */
  readonly name: string;
  /** Best match first; undefined until the first answer. */
  readonly hits: readonly FilesSpaceSearchHit[] | undefined;
  readonly reading: boolean;
  readonly error: Error | null;
  readonly change: (text: string) => void;
  readonly widen: (all: boolean) => void;
  /** Empties the field, which brings the folder back. */
  readonly clear: () => void;
}

export function useFindByName(filesSpace: FilesSpace): FindByName {
  const shown = folderSearchOf(useSearch({ strict: false }));
  const navigate = useNavigate();
  const text = shown.q ?? "";
  const [all, setAll] = useState(shown.all === 1);
  const rested = useRested(text.trim(), FIND_BY_NAME_PAUSE_MS);
  // Emptied, the folder shows at once rather than once typing rests.
  const name = text.trim() === "" ? "" : rested;
  const hits = useQuery({
    ...filesSpaceQueries.search(name, all ? undefined : filesSpace.id),
    enabled: name !== "",
  });
  const keep = (nextText: string, nextAll: boolean): void => {
    void navigate({
      to: ".",
      search: (current: Record<string, unknown>) => ({
        ...current,
        q: nextText === "" ? undefined : nextText,
        all: nextText !== "" && nextAll ? (1 as const) : undefined,
      }),
      replace: true,
    });
  };
  return {
    text,
    all,
    finding: text.trim() !== "",
    name,
    hits: name === "" ? undefined : hits.data,
    reading: name !== "" && hits.isFetching,
    error: name === "" ? null : hits.error,
    change: (nextText) => keep(nextText, all),
    widen: (nextAll) => {
      setAll(nextAll);
      keep(text, nextAll);
    },
    clear: () => keep("", all),
  };
}

/** The field and its scope, at the folder bar's end. */
export function FindByNameField({
  filesSpace,
  find,
}: {
  readonly filesSpace: FilesSpace;
  readonly find: FindByName;
}): ReactNode {
  return (
    <div className="files-find">
      <Input
        aria-label={FIND_BY_NAME}
        placeholder={FIND_BY_NAME}
        type="search"
        size="sm"
        iconLeft={<Icon name="search" size={14} />}
        value={find.text}
        onChange={(event) => find.change(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || find.text === "") return;
          event.preventDefault();
          find.clear();
        }}
      />
      <Select
        aria-label={FIND_SCOPE}
        size="sm"
        value={find.all ? IN_ALL : IN_THIS_ONE}
        options={[
          { value: IN_THIS_ONE, label: inFilesSpaceWords(filesSpace.name) },
          { value: IN_ALL, label: IN_ALL_FILES_SPACES },
        ]}
        onChange={(value) => find.widen(value === IN_ALL)}
      />
    </div>
  );
}

/** The value once it has stayed the same for `pauseMs`. */
function useRested(value: string, pauseMs: number): string {
  const [rested, setRested] = useState(value);
  useEffect(() => {
    if (value === rested) return;
    const timer = setTimeout(() => setRested(value), pauseMs);
    return () => clearTimeout(timer);
  }, [value, rested, pauseMs]);
  return rested;
}
