import { useQuery } from "@tanstack/react-query";
import type { PullRequestEnd, TaskStage } from "@the-office/contracts";
import { Badge, Tooltip, usePhone } from "@the-office/ui";
import { useId, type ReactNode } from "react";
import { roleQueries } from "../../api/people.ts";
import { useSignedInUserId } from "../../shell/use-user-name.ts";
import { PULL_REQUEST_END_BADGE, pullRequestEndWords } from "./pull-request-words.ts";
import type { RecordAction } from "./record-actions.tsx";
import { pullRequestUrlOf } from "./stage-words.ts";

/**
 * "Open pull request" in a Task's head, once its Publish has opened one: a Go to icon, opening it in
 * a new tab; once the pull request was merged or closed, a badge beside it says so.
 */
export function pullRequestAction(
  taskStages: readonly TaskStage[] | null | undefined,
  pullRequestEnd: PullRequestEnd | null = null,
): RecordAction | undefined {
  const url = pullRequestUrlOf(taskStages) ?? pullRequestEnd?.url;
  if (url === undefined) return undefined;
  return {
    key: "open-pull-request",
    label: "Open pull request",
    icon: "external-link",
    zone: "go-to",
    onSelect: () => window.open(url, "_blank", "noopener,noreferrer"),
    link: (anchor) => <a {...anchor} href={url} target="_blank" rel="noopener noreferrer" />,
    ...(pullRequestEnd !== null && { mark: <PullRequestEndBadge end={pullRequestEnd} /> }),
  };
}

/** "Pull request merged" or "Pull request closed", with how, by whom and when on hover, or as a caption on a phone. */
export function PullRequestEndBadge({ end }: { readonly end: PullRequestEnd }): ReactNode {
  const roles = useQuery(roleQueries.list()).data;
  const signedInUserId = useSignedInUserId();
  const phone = usePhone();
  const captionId = useId();
  const words = pullRequestEndWords(end, roles, signedInUserId);
  const badge = (
    <Badge tone={end.outcome === "merged" ? "success" : "neutral"}>
      {PULL_REQUEST_END_BADGE[end.outcome]}
    </Badge>
  );
  // Without hover the details are a caption beside the badge, which its description names.
  if (phone) {
    return (
      <>
        <span aria-describedby={captionId}>{badge}</span>
        <span id={captionId} className="task-head-caption">
          {words}
        </span>
      </>
    );
  }
  return (
    <Tooltip content={words} focusable>
      {badge}
    </Tooltip>
  );
}
