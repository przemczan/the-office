import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { Project, ShelfToolWorkChangeContent } from "@the-office/contracts";
import type { ReactNode } from "react";
import { taskQueries } from "../api/work.ts";
import { useEveryPipelineRead } from "./pipelines/use-pipelines.ts";
import { ProjectChip } from "./project-chip.tsx";
import { tokenCountWords } from "./shelf-tool-words.ts";
import { pageOfRecord } from "./shelf-tools/page-of-record.ts";
import { WORK_NAMES } from "./tool-create-words.ts";
import { ToolFieldChanges } from "./tool-field-changes.tsx";
import { useToolOnShelf } from "./use-tool-on-shelf.ts";
import { UsageEstimateLine, useUsageEstimate } from "./work/usage-estimate-line.tsx";
import "./tool-create-content.css";

/** The Task or Idea a tool asks to change, drop or start, and what it would do with it. */
export function ToolWorkChangeContent({
  toolId,
  content,
  projects,
}: {
  readonly toolId: string;
  readonly content: ShelfToolWorkChangeContent;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  const { of, id, title, projectId } = content;
  return (
    <>
      <dl className="tool-create-facts">
        <dt>{WORK_NAMES[of].name}</dt>
        <dd>
          {/* In a tab of its own, as leaving the page of an open tool declines what it asks. */}
          <Link {...pageOfRecord({ kind: of, id })} target="_blank">
            <bdi>{title}</bdi>
          </Link>
        </dd>
        <dt>Project</dt>
        <dd>
          <ProjectChip projectId={projectId} projects={projects} />
        </dd>
        {content.record === "start" && <PipelineFact taskId={id} />}
      </dl>
      {content.record === "change" && (
        <ToolFieldChanges change={content.change} before="Now" after="As it would be" />
      )}
      {content.record === "start" && <WhatStartingUses toolId={toolId} taskId={id} />}
    </>
  );
}

function PipelineFact({ taskId }: { readonly taskId: string }): ReactNode {
  const { data: task } = useQuery(taskQueries.one(taskId));
  const { pipelines } = useEveryPipelineRead();
  if (!task || !pipelines) return null;
  return (
    <>
      <dt>Pipeline</dt>
      <dd>
        {task.pipelineId === null
          ? "Not chosen yet"
          : (pipelines.find(({ id }) => id === task.pipelineId)?.name ??
            "Removed from the library")}
      </dd>
    </>
  );
}

function WhatStartingUses({
  toolId,
  taskId,
}: {
  readonly toolId: string;
  readonly taskId: string;
}): ReactNode {
  const estimate = useUsageEstimate(taskId);
  const tokenLimit = useToolOnShelf(toolId)?.tokenLimit;
  return (
    <>
      <UsageEstimateLine estimate={estimate} />
      <p className="tool-create-tokens">
        Its tokens count toward the tool's{" "}
        {tokenLimit == null ? "daily token limit" : `${tokenCountWords(tokenLimit)} a day`}.
      </p>
    </>
  );
}
