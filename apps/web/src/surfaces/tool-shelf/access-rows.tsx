import {
  TAKE_BACK_SHELF_TOOL_ACCESS_ACTION,
  type ShelfTool,
  type ShelfToolAccess,
  type ShelfToolAccessSetting,
} from "@the-office/contracts";
import type { ReactNode } from "react";
import { callOfficeAction } from "../../api/api-client.ts";
import { giveShelfToolAccess } from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { AccessRow } from "./access-row.tsx";
import { needTokenLimit, startingLimit } from "./token-limit-words.ts";
import { ToolSchedule } from "./tool-schedule.tsx";
import { useToolChange } from "./use-tool-change.ts";

interface AccessChange {
  readonly key: ShelfToolAccess["key"];
  readonly to: ShelfToolAccessSetting;
}

/** Accesses the version in use asks for, each change counting at once. */
export function AccessRows({
  tool,
  version,
  rows,
  onPick,
}: {
  readonly tool: ShelfTool;
  /** The version in use, whose reasons show. */
  readonly version: number;
  readonly rows: readonly ShelfToolAccess[];
  /** Asks to pick the Projects, Installed apps or people of one of them. */
  readonly onPick: (row: ShelfToolAccess) => void;
}): ReactNode {
  const setting = useToolChange(tool.id, ({ key, to }: AccessChange) =>
    to === "off"
      ? callOfficeAction(TAKE_BACK_SHELF_TOOL_ACCESS_ACTION, { toolId: tool.id, key })
      : giveShelfToolAccess(tool.id, {
          version,
          key,
          setting: to,
          ...(tool.tokenLimit === null &&
            needTokenLimit([{ key, setting: to }]) && { tokenLimit: startingLimit(tool) }),
        }),
  );
  return (
    <>
      {setting.error && <RefusalAlert title="Its access wasn't changed" error={setting.error} />}
      <ul className="tool-access-rows">
        {rows.map((access) => (
          <AccessRow
            key={access.key}
            row={
              setting.isPending && setting.variables.key === access.key
                ? { ...access, setting: setting.variables.to }
                : access
            }
            backgroundEvents={tool.background?.events}
            onChange={(to) => {
              if (!setting.isPending) setting.mutate({ key: access.key, to });
            }}
            onPick={() => onPick(access)}
          >
            {access.key === "run-on-schedule" && tool.schedule && (
              <ToolSchedule toolId={tool.id} version={version} schedule={tool.schedule} />
            )}
          </AccessRow>
        ))}
      </ul>
    </>
  );
}
