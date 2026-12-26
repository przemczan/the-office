import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { NeedsYouItem, Project } from "@the-office/contracts";
import { Button } from "@the-office/ui";
import type { ReactNode } from "react";
import { nowQueries } from "../../api/notifications.ts";
import { answerShelfToolCreate } from "../../api/shelf-tools.ts";
import { ItemCard } from "../item-card.tsx";
import { RefusalAlert } from "../refusal-alert.tsx";
import { momentWords } from "../time.ts";
import { useToast } from "../toasts.tsx";
import { ToolCreateContent } from "../tool-create-content.tsx";
import {
  asksWords,
  createOutcomeWords,
  createWords,
  DONT_CREATE_IT,
} from "../tool-create-words.ts";
import { ToolMark } from "../tool-mark.tsx";

type ToolRequestItem = Extract<NeedsYouItem, { kind: "tool-request" }>;

/**
 * What a tool asks to create from the background (spec §2.19, "Creating Ideas and Tasks"): the
 * whole Idea or Task as it would be made, answered here.
 */
export function ToolRequestCard({
  item,
  projects,
}: {
  readonly item: ToolRequestItem;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  const title = `The tool ${item.tool.name} ${asksWords(item.content)}`;
  const queryClient = useQueryClient();
  const showToast = useToast();
  const answering = useMutation({
    mutationFn: (create: boolean) => answerShelfToolCreate(item.tool.id, item.requestId, create),
    onSuccess: (outcome, create) => {
      if (create) showToast(createOutcomeWords(item.content, outcome));
      void queryClient.invalidateQueries(nowQueries.now());
    },
  });
  const chosen = answering.isPending ? answering.variables : undefined;
  // An answer taken is final: the card stays only until Now is read again.
  const answered = answering.isPending || answering.isSuccess;
  return (
    <ItemCard edge="decision" label={title}>
      <ToolMark tool={item.tool} size="head" />
      <div className="needs-you-item">
        <div className="needs-you-heading">
          <span className="needs-you-title">{title}</span>
          <time className="needs-you-time" dateTime={item.waitingSince} title="Asked">
            {momentWords(item.waitingSince)}
          </time>
        </div>
        <ToolCreateContent content={item.content} projects={projects} />
        <p className="tool-create-note">A request nobody answers ends after 7 days.</p>
        {answering.error && (
          <RefusalAlert title="Your answer wasn't taken" error={answering.error} />
        )}
        <div className="tool-request-actions">
          <Button
            variant="primary"
            size="sm"
            loading={chosen === true}
            disabled={answered}
            onClick={() => answering.mutate(true)}
          >
            {createWords(item.content)}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            loading={chosen === false}
            disabled={answered}
            onClick={() => answering.mutate(false)}
          >
            {DONT_CREATE_IT}
          </Button>
        </div>
      </div>
    </ItemCard>
  );
}
