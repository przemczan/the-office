import { Controller, Get, Param, Query, UseFilters } from "@nestjs/common";
import {
  publishBranchChoicesQuerySchema,
  publishBranchChoicesSchema,
  type PublishBranchChoices,
  type PublishBranchChoicesQuery,
} from "@the-office/contracts";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import {
  BranchPublications,
  type BranchPublicationOffer,
} from "../../application/branch-publications.js";
import { WorkRefusalsFilter } from "./work-refusals.filter.js";

/**
 * The Publish a branch window's read (spec 2.1.3, "Publish a branch Tasks"): a Project's branches
 * with why each can't be the source, its Pipeline for publishing a branch with its ticks, and the
 * chosen pair's figures. Publish itself is the `publish_branch` Office action's route.
 */
@Controller("projects/:projectId/publish-a-branch")
@UseFilters(WorkRefusalsFilter)
export class PublishABranchController {
  constructor(private readonly publications: BranchPublications) {}

  @Get()
  async choices(
    @Param("projectId") projectId: string,
    @Query(new ContractPipe(publishBranchChoicesQuerySchema))
    { source, target, action }: PublishBranchChoicesQuery,
  ): Promise<PublishBranchChoices> {
    return toChoicesResponse(
      await this.publications.choices(projectId, { source, target, action }),
    );
  }
}

/** The offer as the contract has it, a field left out as null. */
export function toChoicesResponse(offer: BranchPublicationOffer): PublishBranchChoices {
  const { pipeline, pair } = offer;
  return publishBranchChoicesSchema.parse({
    baseBranch: offer.baseBranch,
    branches: offer.branches.map(({ name, kind, refusal }) => ({
      name,
      kind,
      refusal: refusal ?? null,
    })),
    fetchProblem: offer.fetchProblem ?? null,
    pipeline:
      pipeline.kind === "problem"
        ? { problem: pipeline.problem }
        : {
            id: pipeline.id,
            name: pipeline.name,
            stages: pipeline.stages.map(({ key, name, kind, ticked, alwaysRuns }) => ({
              key,
              name,
              kind,
              ticked,
              alwaysRuns,
            })),
          },
    canOpenPullRequest:
      offer.pullRequestRefusal === undefined ? { ok: true } : { reason: offer.pullRequestRefusal },
    sourceRefusal: pair?.sourceRefusal ?? null,
    targetRefusal: pair?.targetRefusal ?? null,
    suggestedCommitMessage: pair?.suggestedCommitMessage ?? null,
    commitCount: pair?.commitCount ?? null,
    targetMovedSinceFork: pair?.targetMovedSinceFork ?? null,
  });
}
