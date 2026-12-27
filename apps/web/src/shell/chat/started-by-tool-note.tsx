import type { Thread } from "@the-office/contracts";
import { Button, Icon } from "@the-office/ui";
import type { ReactNode } from "react";

/**
 * Over the message box of a Thread a Shelf tool started (spec §2.19.1, "Once the user goes on with
 * the Thread"): what stays refused there, and the way to a Thread where it isn't, which carries
 * nothing over.
 */
export function StartedByToolNote({
  thread: { startedByTool, consultation },
  personName,
  startingThread,
  onNewThread,
}: {
  readonly thread: Pick<Thread, "startedByTool" | "consultation">;
  readonly personName: string;
  readonly startingThread: boolean;
  readonly onNewThread: () => void;
}): ReactNode {
  if (!startedByTool) return null;
  const { name } = startedByTool;
  return (
    <div className="chat-started-by-tool" role="note">
      <Icon name="lock" size={14} />
      <span>
        {consultation === null
          ? `Started by the tool ${name}.`
          : `Called from a Thread the tool ${name} started.`}{" "}
        {personName} can't change settings, access or Plans here.
      </span>
      <Button size="sm" variant="secondary" loading={startingThread} onClick={onNewThread}>
        New Thread with {personName}
      </Button>
    </div>
  );
}
