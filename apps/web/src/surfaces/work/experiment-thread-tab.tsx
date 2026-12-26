import { useQuery } from "@tanstack/react-query";
import { Card } from "@the-office/ui";
import type { ReactNode } from "react";
import { threadQueries } from "../../api/conversations.ts";
import { DetailsSwitch } from "../../shell/conversation/details-switch.tsx";
import { ReadOnlyNote } from "../../shell/conversation/thread-composer.tsx";
import { ThreadLoader, ThreadLog } from "../../shell/conversation/thread-view.tsx";
import { EmptyCard } from "../../shell/item-card.tsx";

/** What The Office told the Agent of the tries, and what they wrote and did; nobody writes here. */
export function ExperimentThreadTab({
  experimentId,
  personName,
}: {
  readonly experimentId: string;
  readonly personName: string;
}): ReactNode {
  // Its list is read again as the Thread opens, which the Experiment itself doesn't tell of.
  const threads = useQuery(threadQueries.onExperiment(experimentId));
  if (!threads.data) return <ThreadLoader reads={[threads]} />;
  const threadId = threads.data[0]?.id;
  if (threadId === undefined)
    return <EmptyCard>The Thread opens as the first try begins.</EmptyCard>;
  return (
    <Card title="Thread" actions={<DetailsSwitch />}>
      <Log threadId={threadId} personName={personName} />
      <ReadOnlyNote
        reason={`Only The Office and ${personName} write here. It opens no Decision, so it never waits for you.`}
      />
    </Card>
  );
}

function Log({
  threadId,
  personName,
}: {
  readonly threadId: string;
  readonly personName: string;
}): ReactNode {
  const thread = useQuery(threadQueries.one(threadId));
  return thread.data ? (
    <ThreadLog thread={thread.data} personName={personName} inTimeline />
  ) : (
    <ThreadLoader reads={[thread]} />
  );
}
