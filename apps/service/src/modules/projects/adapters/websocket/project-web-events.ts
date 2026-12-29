import { Injectable, type OnModuleInit } from "@nestjs/common";
import type { ProjectWebEvent, RepositoryCloneWebEvent } from "@the-office/contracts";
import { WebEventForwarding } from "../../../../platform/websocket/web-event-forwarding.js";
import {
  EnvironmentCheckFinished,
  EnvironmentCheckProgressed,
  EnvironmentCheckStarted,
} from "../../domain/environment-check-events.js";
import { GitStateOperationRecorded } from "../../domain/git-state-operation-events.js";
import { WorkstationCommandFinished } from "../../domain/workstation-command-events.js";
import {
  ProjectAdded,
  ProjectAfterPublishingCommandChanged,
  ProjectBeforePublishingCommandChanged,
  ProjectCommandAdded,
  ProjectCommandChanged,
  ProjectCommandRemoved,
  ProjectDefaultPipelineChanged,
  ProjectEnvironmentChanged,
  ProjectFeaturesChanged,
  ProjectCiFailureSettingsChanged,
  ProjectIssueSettingsChanged,
  ProjectKindDefaultPipelineChanged,
  ProjectPipelineForPublishingABranchChanged,
  ProjectImageChanged,
  ProjectInstallCommandChanged,
  ProjectInstallInputsChanged,
  ProjectLimitChanged,
  ProjectMarkChanged,
  ProjectRenamed,
  ProjectPublishingModeChanged,
  ProjectAskWhenNotReportedMetChanged,
  ProjectDeleteMergedBranchesChanged,
  ProjectEngineChanged,
  ProjectRunEnvironmentChanged,
  ProjectAndroidVersionChanged,
  ProjectSkillUseChanged,
  ProjectTestTargetsChanged,
  ProjectActionsChanged,
  ProjectUseProjectSkillsChanged,
} from "../../domain/project-events.js";
import {
  RepositoryCloneFinished,
  RepositoryCloneProgressed,
  RepositoryCloneStarted,
} from "../../domain/repository-clone-events.js";

type WebEventOf<Type extends ProjectWebEvent["type"]> = Omit<
  Extract<ProjectWebEvent, { type: Type }>,
  "occurredAt"
>;

/**
 * Every Project event reaches the web, naming the Project, so an open page refetches it; a clone's
 * events name the clone.
 */
@Injectable()
export class ProjectWebEvents implements OnModuleInit {
  constructor(private readonly forwarding: WebEventForwarding) {}

  onModuleInit(): void {
    this.forwarding.forward(ProjectAdded, (event): WebEventOf<"project.added"> => ({
      type: "project.added",
      projectId: event.project.id,
    }));
    this.forwarding.forward(
      ProjectInstallCommandChanged,
      (event): WebEventOf<"project.install-command-changed"> => ({
        type: "project.install-command-changed",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(
      ProjectBeforePublishingCommandChanged,
      (event): WebEventOf<"project.before-publishing-command-changed"> => ({
        type: "project.before-publishing-command-changed",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(
      ProjectAfterPublishingCommandChanged,
      (event): WebEventOf<"project.after-publishing-command-changed"> => ({
        type: "project.after-publishing-command-changed",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(ProjectCommandAdded, (event): WebEventOf<"project.command-added"> => ({
      type: "project.command-added",
      projectId: event.projectId,
      key: event.command.key,
    }));
    this.forwarding.forward(
      ProjectCommandChanged,
      (event): WebEventOf<"project.command-changed"> => ({
        type: "project.command-changed",
        projectId: event.projectId,
        key: event.command.key,
      }),
    );
    this.forwarding.forward(
      ProjectCommandRemoved,
      (event): WebEventOf<"project.command-removed"> => ({
        type: "project.command-removed",
        projectId: event.projectId,
        key: event.key,
      }),
    );
    this.forwarding.forward(
      ProjectEnvironmentChanged,
      (event): WebEventOf<"project.environment-changed"> => ({
        type: "project.environment-changed",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(EnvironmentCheckStarted, (event) => checkChanged(event.projectId));
    this.forwarding.forward(EnvironmentCheckProgressed, (event) => checkChanged(event.projectId));
    this.forwarding.forward(EnvironmentCheckFinished, (event) => checkChanged(event.projectId));
    this.forwarding.forward(
      WorkstationCommandFinished,
      (event): WebEventOf<"project.workstation-command-finished"> => ({
        type: "project.workstation-command-finished",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(
      GitStateOperationRecorded,
      (event): WebEventOf<"project.git-state-operation"> => ({
        type: "project.git-state-operation",
        projectId: event.projectId,
        taskId: event.taskId,
      }),
    );
    this.forwarding.forward(
      ProjectInstallInputsChanged,
      (event): WebEventOf<"project.install-inputs-changed"> => ({
        type: "project.install-inputs-changed",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(
      ProjectPublishingModeChanged,
      (event): WebEventOf<"project.publishing-mode-changed"> => ({
        type: "project.publishing-mode-changed",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(
      ProjectDeleteMergedBranchesChanged,
      (event): WebEventOf<"project.delete-merged-branches-changed"> => ({
        type: "project.delete-merged-branches-changed",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(
      ProjectAskWhenNotReportedMetChanged,
      (event): WebEventOf<"project.ask-when-not-reported-met-changed"> => ({
        type: "project.ask-when-not-reported-met-changed",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(
      ProjectRunEnvironmentChanged,
      (event): WebEventOf<"project.run-environment-changed"> => ({
        type: "project.run-environment-changed",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(
      ProjectAndroidVersionChanged,
      (event): WebEventOf<"project.android-version-changed"> => ({
        type: "project.android-version-changed",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(
      ProjectLimitChanged,
      (event): WebEventOf<"project.project-limit-changed"> => ({
        type: "project.project-limit-changed",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(ProjectRenamed, (event): WebEventOf<"project.renamed"> => ({
      type: "project.renamed",
      projectId: event.projectId,
    }));
    this.forwarding.forward(ProjectMarkChanged, (event): WebEventOf<"project.mark-changed"> => ({
      type: "project.mark-changed",
      projectId: event.projectId,
    }));
    this.forwarding.forward(ProjectImageChanged, (event): WebEventOf<"project.image-changed"> => ({
      type: "project.image-changed",
      projectId: event.projectId,
      key: event.key,
      palette: event.palette,
    }));
    this.forwarding.forward(
      ProjectUseProjectSkillsChanged,
      (event): WebEventOf<"project.use-project-skills-changed"> => ({
        type: "project.use-project-skills-changed",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(
      ProjectSkillUseChanged,
      (event): WebEventOf<"project.skill-use-changed"> => ({
        type: "project.skill-use-changed",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(
      ProjectDefaultPipelineChanged,
      (event): WebEventOf<"project.default-pipeline-changed"> => ({
        type: "project.default-pipeline-changed",
        projectId: event.projectId,
      }),
    );
    // A Kind's own default is one more default Pipeline: the page refetches the Project either way.
    this.forwarding.forward(
      ProjectKindDefaultPipelineChanged,
      (event): WebEventOf<"project.default-pipeline-changed"> => ({
        type: "project.default-pipeline-changed",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(
      ProjectPipelineForPublishingABranchChanged,
      (event): WebEventOf<"project.default-pipeline-changed"> => ({
        type: "project.default-pipeline-changed",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(
      ProjectTestTargetsChanged,
      (event): WebEventOf<"project.test-targets-changed"> => ({
        type: "project.test-targets-changed",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(
      ProjectActionsChanged,
      (event): WebEventOf<"project.actions-changed"> => ({
        type: "project.actions-changed",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(
      ProjectIssueSettingsChanged,
      (event): WebEventOf<"project.issue-settings-changed"> => ({
        type: "project.issue-settings-changed",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(
      ProjectCiFailureSettingsChanged,
      (event): WebEventOf<"project.ci-failure-settings-changed"> => ({
        type: "project.ci-failure-settings-changed",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(
      ProjectFeaturesChanged,
      (event): WebEventOf<"project.features-changed"> => ({
        type: "project.features-changed",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(
      ProjectEngineChanged,
      (event): WebEventOf<"project.engine-changed"> => ({
        type: "project.engine-changed",
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(RepositoryCloneStarted, (event) => cloneChanged(event.clone.id));
    this.forwarding.forward(RepositoryCloneProgressed, (event) => cloneChanged(event.cloneId));
    this.forwarding.forward(RepositoryCloneFinished, (event) => cloneChanged(event.clone.id));
  }
}

function cloneChanged(cloneId: string): Omit<RepositoryCloneWebEvent, "occurredAt"> {
  return { type: "repository-clone.changed", cloneId };
}

function checkChanged(projectId: string): WebEventOf<"project.environment-check-changed"> {
  return { type: "project.environment-check-changed", projectId };
}
