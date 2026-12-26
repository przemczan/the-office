import { useMutation, useQuery } from "@tanstack/react-query";
import type { ShelfToolCallOutcome, ShelfToolCreateContent } from "@the-office/contracts";
import { Button, Dialog } from "@the-office/ui";
import type { ReactNode } from "react";
import { projectQueries } from "../../api/projects.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { useToast } from "../../shell/toasts.tsx";
import { ToolCreateContent } from "../../shell/tool-create-content.tsx";
import {
  asksWords,
  createOutcomeWords,
  createWords,
  DONT_CREATE_IT,
} from "../../shell/tool-create-words.ts";
import { useFocusFromTheTool } from "../../shell/shelf-tools/use-focus-from-the-tool.ts";
import { useHoldPresses } from "../../shell/shelf-tools/use-hold-presses.ts";

/** What allowing it does, and the access that has the tool ask no more. */
const AFTER = {
  task: { comesTo: "the Task comes to Backlog with Auto mode off", access: "Create Tasks" },
  idea: { comesTo: "the Idea waits in Ideas", access: "Capture Ideas" },
} as const;

/**
 * A tool asks to create an Idea or a Task (spec screens/tool-shelf.md, "Asked first"): the whole of
 * it, and the user's answer. Closing it is "Don't create it", but where `onLeave` leaves it waiting.
 */
export function AskToCreateDialog({
  toolName,
  content,
  answer,
  onLeave,
}: {
  readonly toolName: string;
  readonly content: ShelfToolCreateContent;
  readonly answer: (create: boolean) => Promise<ShelfToolCallOutcome>;
  /** Closes it with no answer, for one that can wait: no call of the tool's does. */
  readonly onLeave?: () => void;
}): ReactNode {
  const { comesTo, access } = AFTER[content.record];
  const { data: projects } = useQuery(projectQueries.list());
  const showToast = useToast();
  const takesPresses = useHoldPresses();
  const body = useFocusFromTheTool();
  const answering = useMutation({
    mutationFn: answer,
    onSuccess: (outcome, create) => {
      if (create) showToast(createOutcomeWords(content, outcome));
    },
  });
  const choose = (create: boolean): void => {
    if (!answering.isPending) answering.mutate(create);
  };
  const chosen = answering.isPending ? answering.variables : undefined;
  return (
    <Dialog
      size="medium"
      title={`${toolName} ${asksWords(content)}`}
      unsavedChanges={false}
      stacksBarOnPhone
      onClose={onLeave ?? (() => choose(false))}
      aboveBar={
        <div className="tool-ask-foot">
          {answering.error && (
            <RefusalAlert title="Your answer wasn't taken" error={answering.error} />
          )}
          <p className="tool-hint">
            These are the tool's words. Nothing starts by itself: {comesTo}. To stop being asked,
            set {access} to Allowed on the tool's Access tab.
          </p>
        </div>
      }
      actions={
        <>
          <Button
            variant="primary"
            loading={chosen === true}
            disabled={!takesPresses || answering.isPending}
            onClick={() => choose(true)}
          >
            {createWords(content)}
          </Button>
          <Button
            variant="secondary"
            loading={chosen === false}
            disabled={!takesPresses || answering.isPending}
            onClick={() => choose(false)}
          >
            {DONT_CREATE_IT}
          </Button>
        </>
      }
    >
      <div ref={body} tabIndex={-1} className="dialog-stack tool-ask">
        <ToolCreateContent content={content} projects={projects} />
      </div>
    </Dialog>
  );
}
