import { useQuery } from "@tanstack/react-query";
import {
  shelfToolAccessEntry,
  type ShelfToolAccess,
  type ShelfToolAccessSetting,
  type ShelfToolEventKind,
} from "@the-office/contracts";
import { Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { roleQueries } from "../../api/people.ts";
import { shelfToolQueries } from "../../api/shelf-tools.ts";
import { setOffWords } from "./background-words.ts";
import { settingsToGive } from "./access-groups.ts";
import { ownChoiceOf, type OwnChoice } from "./own-choice.ts";
import { GivenByPerson, RowGiverMark } from "./row-giver.tsx";
import { SettingRow, ToolSays } from "./setting-row.tsx";

/**
 * One access a version asks for: The Office's words, the tool's own reason, its setting and, while
 * it isn't Off, who gave it and the Projects, Installed apps or people picked for it.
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
  /** Asks to pick the row's Projects, Installed apps or people. */
  readonly onPick: () => void;
  /** What else the user sets for it, shown while it isn't Off. */
  readonly children?: ReactNode;
}): ReactNode {
  const { title, letsTheTool } = shelfToolAccessEntry(row.key);
  const { data: known } = useQuery({
    ...shelfToolQueries.people(),
    enabled: (row.people?.length ?? 0) > 0,
  });
  const giver = row.setting === "off" ? null : row.givenBy;
  const { data: roles } = useQuery({
    ...roleQueries.list(),
    enabled: giver !== null && giver.roleKey !== null,
  });
  const choice = ownChoiceOf(row, known?.people);
  return (
    <SettingRow
      title={title}
      mark={giver && <RowGiverMark giver={giver} roles={roles} />}
      words={
        <>
          <p>{letsTheTool}</p>
          {row.key === "run-in-background" && backgroundEvents.length > 0 && (
            <p>
              <i>What sets it off:</i> {setOffWords(backgroundEvents)}.
            </p>
          )}
          <ToolSays reason={row.reason} />
          {giver && <GivenByPerson giver={giver} roles={roles} />}
        </>
      }
      settings={settingsToGive(row)}
      value={row.setting}
      onChange={onChange}
    >
      {choice && <OwnChoiceButton title={title} choice={choice} onPick={onPick} />}
      {row.setting !== "off" && children}
    </SettingRow>
  );
}

function OwnChoiceButton({
  title,
  choice: { words, icon, nothingPicked },
  onPick,
}: {
  readonly title: string;
  readonly choice: OwnChoice;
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
        <Icon name={nothingPicked ? "circle-alert" : icon} size={13} />
        <span>{words}</span>
        <Icon name="chevron-down" size={13} />
      </button>
    </div>
  );
}
