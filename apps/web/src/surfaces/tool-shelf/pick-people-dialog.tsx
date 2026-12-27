import type { ShelfToolAccess } from "@the-office/contracts";
import { Button, Dialog } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { setShelfToolPeople } from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { PeoplePicker } from "./people-picker.tsx";
import { PICKING_PEOPLE_TITLE } from "./row-people.ts";
import { useToolChange } from "./use-tool-change.ts";

/** The Access tab's window to pick the people a row may ask in. */
export function PickPeopleDialog({
  toolId,
  row: { key, people },
  onClose,
}: {
  readonly toolId: string;
  readonly row: ShelfToolAccess;
  readonly onClose: () => void;
}): ReactNode {
  const [before] = useState(() => people ?? []);
  const [picked, setPicked] = useState<readonly string[]>(before);
  const saving = useToolChange(toolId, (chosen: readonly string[]) =>
    setShelfToolPeople(toolId, { key, people: [...chosen] }),
  );
  return (
    <Dialog
      size="small"
      title={PICKING_PEOPLE_TITLE}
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
        {saving.error && <RefusalAlert title="Its people weren't changed" error={saving.error} />}
        <PeoplePicker value={picked} disabled={saving.isPending} onChange={setPicked} />
      </div>
    </Dialog>
  );
}
