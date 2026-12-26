import type { ShelfToolAccess } from "@the-office/contracts";
import { Button, Dialog } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { setShelfToolInstalledApps } from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { InstalledAppsPicker } from "./installed-apps-picker.tsx";
import { pickingAppsTitle } from "./row-installed-apps.ts";
import { useToolChange } from "./use-tool-change.ts";

/** The Access tab's window to pick a row's Installed apps in. */
export function PickInstalledAppsDialog({
  toolId,
  row: { key, installedApps },
  onClose,
}: {
  readonly toolId: string;
  readonly row: ShelfToolAccess;
  readonly onClose: () => void;
}): ReactNode {
  const [before] = useState(() => installedApps ?? []);
  const [picked, setPicked] = useState<readonly string[]>(before);
  const saving = useToolChange(toolId, (apps: readonly string[]) =>
    setShelfToolInstalledApps(toolId, { key, installedApps: [...apps] }),
  );
  return (
    <Dialog
      size="small"
      title={pickingAppsTitle(key)}
      unsavedChanges={picked !== before}
      onClose={onClose}
      actions={
        <Button
          variant="primary"
          loading={saving.isPending}
          disabled={picked === before}
          onClick={() => saving.mutate(picked, { onSuccess: onClose })}
        >
          Save
        </Button>
      }
    >
      <div className="dialog-stack">
        {saving.error && (
          <RefusalAlert title="Its Installed apps weren't changed" error={saving.error} />
        )}
        <InstalledAppsPicker
          row={key}
          value={picked}
          disabled={saving.isPending}
          onChange={setPicked}
        />
      </div>
    </Dialog>
  );
}
