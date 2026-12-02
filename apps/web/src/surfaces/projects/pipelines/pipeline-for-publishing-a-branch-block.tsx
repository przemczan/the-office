import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Project, Stage } from "@the-office/contracts";
import { Checkbox } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { changePipelineForPublishingABranch, projectQueries } from "../../../api/projects.ts";
import {
  choiceById,
  defaultPipelineChoices,
  type PipelineChoiceGroup,
} from "../../../shell/pipelines/pipeline-choices.ts";
import { PipelinePicker } from "../../../shell/pipelines/pipeline-picker.tsx";
import { STAGE_KIND_NAMES } from "../../../shell/pipelines/stage-edits.ts";
import { useProjectPipelineChoices } from "../../../shell/pipelines/use-pipelines.ts";
import { useToast } from "../../../shell/toasts.tsx";
import { ProjectBlock } from "../project-block.tsx";

const NO_PUBLISH_STAGE = "No Publish Stage: nothing would be published.";
const PUBLISH_ALWAYS_RUNS = "Publish always runs.";

/**
 * The Pipeline a Publish a branch Task follows and the Stages ticked by default (spec
 * screens/project-page.md, "Pipeline for publishing a branch"). Each change saves at once; a
 * Pipeline with no Publish Stage is listed disabled with why; picking another resets the ticks.
 */
export function PipelineForPublishingABranchBlock({
  project,
}: {
  readonly project: Project;
}): ReactNode {
  const library = useProjectPipelineChoices(project.id);
  const groups: PipelineChoiceGroup[] = library
    ? defaultPipelineChoices(project, library.officeWide, library.projectPipelines).map(
        ({ label, choices }) => ({
          label,
          choices: choices.map((choice) => ({
            ...choice,
            disabledWhy:
              choice.disabledWhy ??
              (choice.stages.some(({ kind }) => kind === "publish") ? undefined : NO_PUBLISH_STAGE),
          })),
        }),
      )
    : [];
  const queryClient = useQueryClient();
  const showToast = useToast();
  const [resetFor, setResetFor] = useState<string | null>(null);
  const { pipelineId, untickedStages } = project.pipelineForPublishingABranch;
  const chosen = choiceById(groups, pipelineId);
  const keep = (saved: Project): void => {
    queryClient.setQueryData(projectQueries.one(saved.id).queryKey, saved);
  };
  const choosing = useMutation({
    mutationFn: (id: string) => changePipelineForPublishingABranch(project.id, { pipelineId: id }),
    onSuccess: (saved, id) => {
      keep(saved);
      const name = choiceById(groups, id)?.name ?? id;
      setResetFor(name);
      showToast(`${saved.name} publishes a branch by ${name} now.`);
    },
  });
  const ticking = useMutation({
    mutationFn: ({ stage, ticked }: { readonly stage: Stage; readonly ticked: boolean }) =>
      changePipelineForPublishingABranch(project.id, {
        untickedStages: ticked
          ? untickedStages.filter((key) => key !== stage.key)
          : [...untickedStages.filter((key) => key !== stage.key), stage.key],
      }),
    onSuccess: (saved, { stage, ticked }) => {
      keep(saved);
      setResetFor(null);
      showToast(`${stage.name} is ${ticked ? "ticked" : "unticked"} by default now.`);
    },
  });
  return (
    <ProjectBlock icon="git-merge" title="Pipeline for publishing a branch">
      <div className="project-setting">
        <div className="project-setting-words">
          <span className="project-setting-name">Every Publish a branch Task</span>
          <span className="project-setting-line">
            The Pipeline a Publish a branch Task follows.
          </span>
        </div>
        <div className="project-setting-control">
          <PipelinePicker
            label="Pipeline for publishing a branch"
            labelHidden
            size="sm"
            placeholder="Choose a Pipeline for publishing a branch"
            value={pipelineId ?? ""}
            groups={groups}
            disabled={library === undefined || choosing.isPending}
            onChange={(id) => choosing.mutate(id)}
          />
        </div>
      </div>
      {pipelineId === null && (
        <p className="project-block-text">Choose a Pipeline for publishing a branch.</p>
      )}
      {resetFor !== null && (
        <p className="project-block-text">
          The Stages ticked by default were reset for {resetFor}.
        </p>
      )}
      {choosing.error && (
        <p className="project-block-error" role="alert">
          {choosing.error.message}
        </p>
      )}
      {chosen && (
        <>
          <h4 className="project-group-label">Stages ticked by default</h4>
          {chosen.stages.map((stage) => {
            const isPublish = stage.kind === "publish";
            const failed =
              ticking.error && ticking.variables?.stage.key === stage.key ? ticking.error : null;
            return (
              <div key={stage.key} className="project-setting">
                <span title={isPublish ? PUBLISH_ALWAYS_RUNS : undefined}>
                  <Checkbox
                    label={stage.name}
                    description={STAGE_KIND_NAMES[stage.kind]}
                    checked={isPublish || !untickedStages.includes(stage.key)}
                    disabled={isPublish || ticking.isPending}
                    onChange={(ticked) => ticking.mutate({ stage, ticked })}
                  />
                </span>
                {failed && (
                  <p className="project-block-error" role="alert">
                    {failed.message}
                  </p>
                )}
              </div>
            );
          })}
        </>
      )}
    </ProjectBlock>
  );
}
