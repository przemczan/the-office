import { useMutation, useQuery } from "@tanstack/react-query";
import type {
  ShelfTool,
  ShelfToolCallOutcome,
  ShelfToolRequestContent,
} from "@the-office/contracts";
import { Button, Dialog } from "@the-office/ui";
import type { ReactNode } from "react";
import { projectQueries } from "../../api/projects.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { useToast } from "../../shell/toasts.tsx";
import { ToolCreateContent } from "../../shell/tool-create-content.tsx";
import { requestOutcomeWords, requestWords } from "../../shell/tool-create-words.ts";
import { useFocusFromTheTool } from "../../shell/shelf-tools/use-focus-from-the-tool.ts";
import { useHoldPresses } from "../../shell/shelf-tools/use-hold-presses.ts";

/** What comes of allowing it, where that needs saying, and the access that has the tool ask no more. */
function afterwards(content: ShelfToolRequestContent): {
  readonly comesOfIt?: string;
  readonly access: string;
} {
  switch (content.record) {
    case "task":
      return {
        comesOfIt: "Nothing starts by itself: the Task comes to Backlog with Auto mode off.",
        access: "Create Tasks",
      };
    case "idea":
      return {
        comesOfIt: "Nothing starts by itself: the Idea waits in Ideas.",
        access: "Capture Ideas",
      };
    case "question":
      return {
        comesOfIt: `${content.person.name} works with their own Office tools. Settings, access and Plans stay refused.`,
        access: "Ask people",
      };
    case "change":
    case "drop":
      return { access: "Change Tasks and Ideas" };
    case "start":
      return { access: "Start Tasks" };
  }
}

/**
 * A tool asks to create, change, drop or start work, or to put a question to a person (spec
 * screens/tool-shelf.md, "Asked first"): the whole of it, and the user's answer. Closing it
 * declines, but where `onLeave` leaves it waiting.
 */
export function AskToCreateDialog({
  tool,
  content,
  answer,
  onLeave,
}: {
  readonly tool: Pick<ShelfTool, "id" | "name">;
  readonly content: ShelfToolRequestContent;
  readonly answer: (allow: boolean) => Promise<ShelfToolCallOutcome>;
  /** Closes it with no answer, for one that can wait: no call of the tool's does. */
  readonly onLeave?: () => void;
}): ReactNode {
  const { comesOfIt, access } = afterwards(content);
  const words = requestWords(content);
  const { data: projects } = useQuery(projectQueries.list());
  const showToast = useToast();
  const takesPresses = useHoldPresses();
  const body = useFocusFromTheTool();
  const answering = useMutation({
    mutationFn: answer,
    onSuccess: (outcome, allow) => {
      if (allow) showToast(requestOutcomeWords(content, outcome));
    },
  });
  const choose = (allow: boolean): void => {
    if (!answering.isPending) answering.mutate(allow);
  };
  const chosen = answering.isPending ? answering.variables : undefined;
  return (
    <Dialog
      size="medium"
      title={`${tool.name} ${words.asks}`}
      unsavedChanges={false}
      stacksBarOnPhone
      onClose={onLeave ?? (() => choose(false))}
      aboveBar={
        <div className="tool-ask-foot">
          {answering.error && (
            <RefusalAlert title="Your answer wasn't taken" error={answering.error} />
          )}
          <p className="tool-hint">
            These are the tool's words. {comesOfIt && `${comesOfIt} `}To stop being asked, set{" "}
            {access} to Allowed on the tool's Access tab.
          </p>
        </div>
      }
      actions={
        <>
          <Button
            variant={content.record === "drop" ? "danger" : "primary"}
            loading={chosen === true}
            disabled={!takesPresses || answering.isPending}
            onClick={() => choose(true)}
          >
            {words.allow}
          </Button>
          <Button
            variant="secondary"
            loading={chosen === false}
            disabled={!takesPresses || answering.isPending}
            onClick={() => choose(false)}
          >
            {words.decline}
          </Button>
        </>
      }
    >
      <div ref={body} tabIndex={-1} className="dialog-stack tool-ask">
        <ToolCreateContent toolId={tool.id} content={content} projects={projects} />
      </div>
    </Dialog>
  );
}
