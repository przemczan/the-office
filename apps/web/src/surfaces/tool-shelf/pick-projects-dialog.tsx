import type { ShelfToolRowProjects } from "@the-office/contracts";
import { Button, Dialog } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { setShelfToolProjects } from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { ProjectsPicker } from "./projects-picker.tsx";
import { pickedNow, pickingTitle, type PickTarget } from "./row-projects.ts";
import { useToolChange } from "./use-tool-change.ts";

/** The Access tab's window to pick Projects in, on a phone a Sheet as every small window is. */
export function PickProjectsDialog({
  toolId,
  target,
  onClose,
}: {
  readonly toolId: string;
  readonly target: PickTarget;
  readonly onClose: () => void;
}): ReactNode {
  const [before] = useState(() => pickedNow(target));
  const [picked, setPicked] = useState(before);
  const saving = useToolChange(toolId, (projects: ShelfToolRowProjects) =>
    setShelfToolProjects(toolId, { keys: target.rows.map(({ key }) => key), ...projects }),
  );
  return (
    <Dialog
      size="small"
      title={pickingTitle(target)}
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
        {saving.error && <RefusalAlert title="Its Projects weren't changed" error={saving.error} />}
        <ProjectsPicker
          target={target}
          value={picked}
          disabled={saving.isPending}
          onChange={setPicked}
        />
      </div>
    </Dialog>
  );
}
