import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  RENAME_SHELF_TOOL_ACTION,
  SHELF_TOOL_ICONS,
  SHELF_TOOL_NAME_MAX_LENGTH,
  SHELF_TOOL_WHAT_IT_DOES_MAX_LENGTH,
  shelfToolColourSchema,
  type ShelfTool,
  type ShelfToolDetails,
} from "@the-office/contracts";
import { Button, Dialog, Input } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { callOfficeAction } from "../../api/api-client.ts";
import { SHELF_TOOLS } from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { ToolMark } from "../../shell/tool-mark.tsx";

/** Name and icon: what the shelf shows the tool by, which makes no version. */
export function NameAndIconDialog({
  tool,
  onClose,
}: {
  readonly tool: ShelfTool;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const [details, setDetails] = useState<ShelfToolDetails>({
    name: tool.name,
    whatItDoes: tool.whatItDoes,
    icon: tool.icon,
    colour: tool.colour,
  });
  const change = (changed: Partial<ShelfToolDetails>): void =>
    setDetails((now) => ({ ...now, ...changed }));
  const saving = useMutation({
    mutationFn: () => callOfficeAction(RENAME_SHELF_TOOL_ACTION, { toolId: tool.id, ...details }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: SHELF_TOOLS });
      onClose();
    },
  });
  return (
    <Dialog
      size="medium"
      title="Name and icon"
      onClose={onClose}
      actions={
        <Button
          variant="primary"
          loading={saving.isPending}
          disabled={details.name.trim() === "" || details.whatItDoes.trim() === ""}
          onClick={() => saving.mutate()}
        >
          Save
        </Button>
      }
    >
      <div className="dialog-stack">
        {saving.error && <RefusalAlert title="That wasn't saved" error={saving.error} />}
        <Input
          label="Name"
          value={details.name}
          maxLength={SHELF_TOOL_NAME_MAX_LENGTH}
          onChange={(event) => change({ name: event.target.value })}
        />
        <Input
          label="What it does"
          hint="One line, shown on its tile."
          value={details.whatItDoes}
          maxLength={SHELF_TOOL_WHAT_IT_DOES_MAX_LENGTH}
          onChange={(event) => change({ whatItDoes: event.target.value })}
        />
        <MarkTiles
          label="Icon"
          choices={SHELF_TOOL_ICONS}
          picked={details.icon}
          markOf={(icon) => ({ icon, colour: details.colour })}
          onPick={(icon) => change({ icon })}
        />
        <MarkTiles
          label="Colour"
          choices={shelfToolColourSchema.options}
          picked={details.colour}
          markOf={(colour) => ({ icon: details.icon, colour })}
          onPick={(colour) => change({ colour })}
        />
      </div>
    </Dialog>
  );
}

/** A row of marks to pick one of, each named in plain words: "train front". */
function MarkTiles<Choice extends string>({
  label,
  choices,
  picked,
  markOf,
  onPick,
}: {
  readonly label: string;
  readonly choices: readonly Choice[];
  readonly picked: Choice;
  readonly markOf: (choice: Choice) => Pick<ShelfToolDetails, "icon" | "colour">;
  readonly onPick: (choice: Choice) => void;
}): ReactNode {
  return (
    <div className="tool-mark-tiles" role="group" aria-label={label}>
      <span>{label}</span>
      <div>
        {choices.map((choice) => (
          <button
            key={choice}
            type="button"
            aria-label={choice.replace(/-\d+$/, "").replaceAll("-", " ")}
            aria-pressed={choice === picked}
            onClick={() => onPick(choice)}
          >
            <ToolMark tool={markOf(choice)} />
          </button>
        ))}
      </div>
    </div>
  );
}
