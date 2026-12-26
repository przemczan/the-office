import {
  shelfToolAccessSettingSchema,
  type ShelfToolAccessSetting,
  type ShelfToolAskedAccess,
} from "@the-office/contracts";
import { SegmentedControl } from "@the-office/ui";
import type { ReactNode } from "react";
import { shelfToolAccessWords } from "../../shell/shelf-tool-words.ts";

const SETTINGS = [
  { value: "off", label: "Off" },
  { value: "allowed", label: "Allowed" },
];

/** One access a version asks for: The Office's words, then the tool's own reason, then its setting. */
export function AccessRow({
  asked,
  setting,
  onChange,
}: {
  readonly asked: ShelfToolAskedAccess;
  readonly setting: ShelfToolAccessSetting;
  readonly onChange: (setting: ShelfToolAccessSetting) => void;
}): ReactNode {
  const { title, letsTheTool } = shelfToolAccessWords(asked.key);
  return (
    <li className="tool-access">
      <div className="tool-access-words">
        <b>{title}</b>
        <p>{letsTheTool}</p>
        <p>
          <i>The tool says:</i> {asked.reason}
        </p>
      </div>
      <div className="tool-access-setting" role="group" aria-label={title}>
        <SegmentedControl
          options={SETTINGS}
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
