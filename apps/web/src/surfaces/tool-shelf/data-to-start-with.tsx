import { useQuery } from "@tanstack/react-query";
import type {
  ShelfTool,
  ShelfToolData,
  ShelfToolDataCopy,
  ShelfToolVersion,
  UseReviewedShelfToolVersion,
} from "@the-office/contracts";
import { Badge, RadioList } from "@the-office/ui";
import { useId, useState, type ReactNode } from "react";
import { shelfToolQueries } from "../../api/shelf-tools.ts";
import { fileSizeWords } from "../../shell/repository-files/repository-files-words.ts";
import { momentWords } from "../../shell/time.ts";
import { takenBeforeWords, valuesWords } from "./saved-data-words.ts";

/** What a version starts with, and what the user chose of it. */
export interface StartingData {
  /** False while the saved data is still being read. */
  readonly known: boolean;
  /** What the tool saved, undefined while that is nothing. */
  readonly saved: ShelfToolData | undefined;
  /** What to send, given only for a version that reads an older shape than the saved data has. */
  readonly chosen: UseReviewedShelfToolVersion["data"];
  /** The newest copy the version can read. */
  readonly copy: ShelfToolDataCopy | undefined;
  readonly choose: (from: "copy" | "now") => void;
  /** Whether the user chose other data than it starts at. */
  readonly changed: boolean;
}

export function useStartingData(tool: ShelfTool, version: ShelfToolVersion): StartingData {
  const [from, choose] = useState<"copy" | "now">("copy");
  const { data, error } = useQuery(shelfToolQueries.data(tool.id));
  const saved = data !== undefined && data.values > 0 ? data : undefined;
  const copy = data?.copies.find(({ dataFormat }) => dataFormat <= version.dataFormat);
  const readsOlderShape = saved !== undefined && version.dataFormat < saved.dataFormat;
  return {
    known: data !== undefined || error !== null,
    saved,
    chosen: readsOlderShape ? { copyId: from === "copy" ? (copy?.id ?? null) : null } : undefined,
    copy,
    choose,
    changed: from !== "copy",
  };
}

/**
 * The choice of the data a version that reads an older shape starts with (spec 2.19, "Going back");
 * nothing for any other version.
 */
export function DataToStartWith({
  version,
  starting: { saved, chosen, copy, choose },
  disabled,
}: {
  readonly version: number;
  readonly starting: StartingData;
  readonly disabled: boolean;
}): ReactNode {
  const name = useId();
  if (saved === undefined || chosen === undefined) return null;
  const asItIsNow = `${valuesWords(saved.values)}, ${fileSizeWords(saved.bytes)}. Version ${version} may show it wrong, or not open.`;
  if (copy === undefined) {
    return (
      <p className="dialog-text">
        The saved data changed shape since, and no copy version {version} can read is kept. So it
        starts with the data as it is now: {asItIsNow} That data is kept as a copy for 30 days, on
        the Data tab.
      </p>
    );
  }
  return (
    <>
      <p className="dialog-text">The saved data changed shape since. Which data to start with?</p>
      <RadioList
        label="Which data to start with"
        name={name}
        value={chosen.copyId === null ? "now" : "copy"}
        disabled={disabled}
        onChange={(picked) => choose(picked === "now" ? "now" : "copy")}
        options={[
          {
            value: "copy",
            label: (
              <DataChoice
                title={`The copy from before ${takenBeforeWords(copy.before)}`}
                words={`Taken ${momentWords(copy.takenAt)}, with ${valuesWords(copy.values)}, ${fileSizeWords(copy.bytes)}. What you saved since isn't in it.`}
              />
            ),
            aside: <Badge size="sm">Recommended</Badge>,
          },
          {
            value: "now",
            label: <DataChoice title="The data as it is now" words={asItIsNow} />,
          },
        ]}
      />
      <p className="dialog-hint">
        The data you don't pick is kept as a copy for 30 days, on the Data tab.
      </p>
    </>
  );
}

function DataChoice({
  title,
  words,
}: {
  readonly title: string;
  readonly words: string;
}): ReactNode {
  return (
    <span className="tool-data-choice">
      <b>{title}</b>
      <small>{words}</small>
    </span>
  );
}
