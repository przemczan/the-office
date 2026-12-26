import type { ShelfTool } from "@the-office/contracts";
import { Button, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { draftAbout, useAskForATool } from "./ask-for-a-tool.ts";

/** Ask for a fix: a new Thread about the tool, as Ask for a change opens; nothing with nobody to ask. */
export function AskForAFix({
  tool,
  hint,
}: {
  readonly tool: ShelfTool;
  readonly hint?: string;
}): ReactNode {
  const { person, ask, asking, error } = useAskForATool();
  if (!person) return null;
  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        iconLeft={<Icon name="message-circle" size={14} />}
        loading={asking}
        onClick={() => ask(draftAbout(tool))}
      >
        Ask for a fix
      </Button>
      {hint !== undefined && <p className="tool-hint">{hint}</p>}
      {error && <RefusalAlert title="No new Thread" error={error} />}
    </>
  );
}
