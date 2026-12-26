import { useMutation, useQuery } from "@tanstack/react-query";
import type { ShelfToolCallOutcome, ShelfToolCreateContent } from "@the-office/contracts";
import { Button, Dialog } from "@the-office/ui";
import { useEffect, useRef, type ReactNode } from "react";
import { projectQueries } from "../../api/projects.ts";
import { ProjectChip } from "../../shell/project-chip.tsx";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { useToast } from "../../shell/toasts.tsx";
import { KIND_NAMES, PRIORITY_NAMES } from "../../shell/work/work-words.ts";
import { useHoldPresses } from "./use-hold-presses.ts";

const WORDS = {
  task: {
    asks: "asks to create a Task",
    create: "Create the Task",
    comesTo: "the Task comes to Backlog with Auto mode off",
    access: "Create Tasks",
    created: "The Task was created in Backlog.",
    notCreated: "The Task wasn't created.",
    noText: "It has no Description.",
  },
  idea: {
    asks: "asks to capture an Idea",
    create: "Create the Idea",
    comesTo: "the Idea waits in Ideas",
    access: "Capture Ideas",
    created: "The Idea was created.",
    notCreated: "The Idea wasn't created.",
    noText: "It has no notes.",
  },
} as const;

/**
 * A tool asks to create an Idea or a Task (spec screens/tool-shelf.md, "Asked first"): the whole of
 * it, and the user's answer. Closing it is "Don't create it".
 */
export function AskToCreateDialog({
  toolName,
  content,
  answer,
}: {
  readonly toolName: string;
  readonly content: ShelfToolCreateContent;
  readonly answer: (create: boolean) => Promise<ShelfToolCallOutcome>;
}): ReactNode {
  const words = WORDS[content.record];
  const showToast = useToast();
  const takesPresses = useHoldPresses();
  const body = useFocusFromTheTool();
  const answering = useMutation({
    mutationFn: answer,
    onSuccess: (outcome, create) => {
      if (!create) return;
      showToast(
        "refusal" in outcome ? `${words.notCreated} ${outcome.refusal.message}` : words.created,
      );
    },
  });
  const choose = (create: boolean): void => {
    if (!answering.isPending) answering.mutate(create);
  };
  const chosen = answering.isPending ? answering.variables : undefined;
  return (
    <Dialog
      size="medium"
      title={`${toolName} ${words.asks}`}
      unsavedChanges={false}
      stacksBarOnPhone
      onClose={() => choose(false)}
      aboveBar={
        <div className="tool-ask-foot">
          {answering.error && (
            <RefusalAlert title="Your answer wasn't taken" error={answering.error} />
          )}
          <p className="tool-hint">
            These are the tool's words. Nothing starts by itself: {words.comesTo}. To stop being
            asked, set {words.access} to Allowed on the tool's Access tab.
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
            {words.create}
          </Button>
          <Button
            variant="secondary"
            loading={chosen === false}
            disabled={!takesPresses || answering.isPending}
            onClick={() => choose(false)}
          >
            Don't create it
          </Button>
        </>
      }
    >
      <div ref={body} tabIndex={-1} className="dialog-stack tool-ask">
        <WhereItGoes content={content} />
        <ToolsWords content={content} noText={words.noText} />
      </div>
    </Dialog>
  );
}

function WhereItGoes({ content }: { readonly content: ShelfToolCreateContent }): ReactNode {
  const { data: projects } = useQuery(projectQueries.list());
  return (
    <dl className="tool-facts">
      <dt>Project</dt>
      <dd>
        <ProjectChip projectId={content.projectId} projects={projects} />
      </dd>
      {content.record === "task" && (
        <>
          <dt>Kind</dt>
          <dd>{KIND_NAMES[content.kind]}</dd>
          <dt>Priority</dt>
          <dd>{PRIORITY_NAMES[content.priority]}</dd>
          <dt>Tags</dt>
          <dd>
            {content.tags.length === 0
              ? "None"
              : content.tags.map((tag, index) => (
                  <bdi key={`${index}-${tag}`} className="tool-ask-tag">
                    {tag}
                  </bdi>
                ))}
          </dd>
          <dt>Comes to</dt>
          <dd>Backlog</dd>
        </>
      )}
    </dl>
  );
}

/**
 * The title and text as plain text in a frame of their own: they may come from the internet, so
 * nothing in them is drawn as a link, a picture or The Office's own words.
 */
function ToolsWords({
  content,
  noText,
}: {
  readonly content: ShelfToolCreateContent;
  readonly noText: string;
}): ReactNode {
  const text = content.record === "task" ? content.description : content.notes;
  return (
    <>
      <div className="tool-ask-words" role="group" aria-label="The tool's words">
        <b dir="auto">{content.title}</b>
        {text !== "" && <p dir="auto">{text}</p>}
      </div>
      {text === "" && <p className="tool-hint">{noText}</p>}
    </>
  );
}

/**
 * Takes the focus from the tool's frame, which would keep Esc and what is typed, and gives it back
 * after. Never on a button, so a key meant for the tool presses none.
 */
function useFocusFromTheTool() {
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    body.current?.focus({ preventScroll: true });
    return () => {
      const nowhere = document.activeElement === null || document.activeElement === document.body;
      if (nowhere && before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, []);
  return body;
}
