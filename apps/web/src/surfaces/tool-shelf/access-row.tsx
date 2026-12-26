import {
  shelfToolAccessEntry,
  type ShelfToolAccess,
  type ShelfToolAccessSetting,
  type ShelfToolEventKind,
} from "@the-office/contracts";
import { Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { setOffWords } from "./background-words.ts";
import { settingsToGive } from "./access-groups.ts";
import { pickedWords, rowsWithNothingPicked } from "./row-projects.ts";
import { SettingRow, ToolSays } from "./setting-row.tsx";

/**
 * One access a version asks for: The Office's words, the tool's own reason, its setting and, while
 * it isn't Off, the Projects picked for it.
 */
export function AccessRow({
  row,
  backgroundEvents = [],
  onChange,
  onPick,
  children,
}: {
  readonly row: ShelfToolAccess;
  /** The events that set its background part off, for Runs in the background to say. */
  readonly backgroundEvents?: readonly ShelfToolEventKind[] | undefined;
  readonly onChange: (setting: ShelfToolAccessSetting) => void;
  /** Asks to pick the row's Projects. */
  readonly onPick: () => void;
  /** What else the user sets for it, shown while it isn't Off. */
  readonly children?: ReactNode;
}): ReactNode {
  const { title, letsTheTool } = shelfToolAccessEntry(row.key);
  return (
    <SettingRow
      title={title}
      words={
        <>
          <p>{letsTheTool}</p>
          {row.key === "run-in-background" && backgroundEvents.length > 0 && (
            <p>
              <i>What sets it off:</i> {setOffWords(backgroundEvents)}.
            </p>
          )}
          <ToolSays reason={row.reason} />
        </>
      }
      settings={settingsToGive(row)}
      value={row.setting}
      onChange={onChange}
    >
      {row.projects !== null && row.setting !== "off" && (
        <OwnChoice
          title={title}
          words={pickedWords(row.projects)}
          nothingPicked={rowsWithNothingPicked([row]).length > 0}
          onPick={onPick}
        />
      )}
      {row.setting !== "off" && children}
    </SettingRow>
  );
}

function OwnChoice({
  title,
  words,
  nothingPicked,
  onPick,
}: {
  readonly title: string;
  readonly words: string;
  readonly nothingPicked: boolean;
  readonly onPick: () => void;
}): ReactNode {
  return (
    <div className="tool-access-choice">
      <button
        type="button"
        className="tool-own-choice"
        data-nothing-picked={nothingPicked || undefined}
        aria-label={`${title}: ${words}`}
        onClick={onPick}
      >
        <Icon name={nothingPicked ? "circle-alert" : "folder-git-2"} size={13} />
        <span>{words}</span>
        <Icon name="chevron-down" size={13} />
      </button>
    </div>
  );
}
