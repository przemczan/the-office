import { shelfToolAccessSettingSchema, type ShelfToolAccessSetting } from "@the-office/contracts";
import { SegmentedControl } from "@the-office/ui";
import type { ReactNode } from "react";

const SETTING_LABELS: Readonly<Record<ShelfToolAccessSetting, string>> = {
  off: "Off",
  asked: "Asked first",
  allowed: "Allowed",
  "read-only": "Read only",
  "read-and-write": "Read and write",
};

/** One thing a user allows a tool: what it is, the words under it, its setting and its own choice. */
export function SettingRow({
  title,
  mark,
  words,
  settings,
  value,
  onChange,
  children,
}: {
  readonly title: string;
  /** What stands beside the title. */
  readonly mark?: ReactNode;
  readonly words: ReactNode;
  readonly settings: readonly ShelfToolAccessSetting[];
  readonly value: ShelfToolAccessSetting;
  readonly onChange: (setting: ShelfToolAccessSetting) => void;
  readonly children?: ReactNode;
}): ReactNode {
  return (
    <li className="tool-access">
      <div className="tool-access-words">
        <b>
          {title}
          {mark}
        </b>
        {words}
      </div>
      <div className="tool-access-setting" role="group" aria-label={title}>
        <SegmentedControl
          options={settings.map((setting) => ({ value: setting, label: SETTING_LABELS[setting] }))}
          value={value}
          onChange={(set) => {
            const chosen = shelfToolAccessSettingSchema.parse(set);
            if (chosen !== value) onChange(chosen);
          }}
        />
      </div>
      {children}
    </li>
  );
}

/** The tool's own reason, never The Office's words. */
export function ToolSays({ reason }: { readonly reason: string }): ReactNode {
  return (
    <p>
      <i>The tool says:</i> {reason}
    </p>
  );
}
