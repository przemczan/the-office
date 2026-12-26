import {
  isShelfToolCreateAccess,
  shelfToolAccessSettingSchema,
  type ShelfToolAccessSetting,
  type ShelfToolAskedAccess,
  type ShelfToolEventKind,
} from "@the-office/contracts";
import { SegmentedControl } from "@the-office/ui";
import type { ReactNode } from "react";
import { shelfToolAccessWords } from "../../shell/shelf-tool-words.ts";
import { setOffWords } from "./background-words.ts";

const OFF = { value: "off", label: "Off" };
const ASKED_FIRST = { value: "asked", label: "Asked first" };
const ALLOWED = { value: "allowed", label: "Allowed" };
const SETTINGS = [OFF, ALLOWED];
const CREATE_SETTINGS = [OFF, ASKED_FIRST, ALLOWED];

/** One access a version asks for: The Office's words, then the tool's own reason, then its setting. */
export function AccessRow({
  asked,
  backgroundEvents = [],
  setting,
  onChange,
}: {
  readonly asked: ShelfToolAskedAccess;
  /** What sets its background part off, for Runs in the background to say. */
  readonly backgroundEvents?: readonly ShelfToolEventKind[] | undefined;
  readonly setting: ShelfToolAccessSetting;
  readonly onChange: (setting: ShelfToolAccessSetting) => void;
}): ReactNode {
  const { title, letsTheTool } = shelfToolAccessWords(asked.key);
  return (
    <li className="tool-access">
      <div className="tool-access-words">
        <b>{title}</b>
        <p>{letsTheTool}</p>
        {asked.key === "run-in-background" && backgroundEvents.length > 0 && (
          <p>
            <i>What sets it off:</i> {setOffWords(backgroundEvents)}.
          </p>
        )}
        <p>
          <i>The tool says:</i> {asked.reason}
        </p>
      </div>
      <div className="tool-access-setting" role="group" aria-label={title}>
        <SegmentedControl
          options={isShelfToolCreateAccess(asked.key) ? CREATE_SETTINGS : SETTINGS}
          value={setting}
          onChange={(value) => {
            const chosen = shelfToolAccessSettingSchema.parse(value);
            if (chosen !== setting) onChange(chosen);
          }}
        />
      </div>
    </li>
  );
}
