import type { PipelineForPublishingABranch } from "@the-office/contracts";

/** A Project's Pipeline for publishing a branch as a fixture has it: the built-in, every Stage ticked. */
export const PIPELINE_FOR_PUBLISHING_A_BRANCH: PipelineForPublishingABranch = {
  pipelineId: "publish-a-branch",
  untickedStages: [],
};
