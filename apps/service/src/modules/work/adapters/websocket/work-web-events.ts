import { Injectable, type OnModuleInit } from "@nestjs/common";
import type { WorkWebEvent } from "@the-office/contracts";
import { WebEventForwarding } from "../../../../platform/websocket/web-event-forwarding.js";
import {
  AttachmentAdded,
  AttachmentMoved,
  AttachmentRemoved,
  AttachmentReplaced,
  FilesSpaceLinkAdded,
} from "../../domain/attachment-events.js";
import {
  IdeaCaptured,
  IdeaDropped,
  IdeaEdited,
  IdeaRestored,
  IdeaShaped,
  IdeaShapedIntoInitiative,
} from "../../domain/idea-events.js";
import { RoadmapChanged } from "../../domain/roadmap-events.js";
import { WaitAdded, WaitRemoved, WaitsChangedOnShaping } from "../../domain/wait-events.js";
import {
  InitiativeArchived,
  InitiativeBranchDeleted,
  InitiativeBranchMade,
  InitiativeCreated,
  InitiativeAutoModeSet,
  InitiativeEngineOverrideSet,
  InitiativeOutcomeWritten,
  InitiativePipelineChosen,
  InitiativePipelinesSet,
  InitiativePlanningStarted,
  InitiativePaused,
  InitiativeRestored,
  InitiativeResumed,
  InitiativeShortNameWritten,
  InitiativeStateChanged,
} from "../../domain/initiative-events.js";
import { AlarmSounded, AllClearGiven } from "../../domain/fire-alarm-events.js";
import {
  ArchivePeriodChanged,
  OfficeWideLimitChanged,
  UsageSettingsChanged,
} from "../../domain/office-limit-events.js";
import {
  TaskLeftQueue,
  QueueOrderChanged,
  TaskQueued,
  TaskQueueReasonsChanged,
} from "../../domain/queue-events.js";
import {
  SavedDropReasonAdded,
  SavedDropReasonRemoved,
  SavedDropReasonRenamed,
  SavedDropReasonUsed,
} from "../../domain/saved-drop-reason-events.js";
import { SavedViewRemoved, SavedViewSaved } from "../../domain/saved-view-events.js";
import {
  TaskCreated,
  TaskDiscarded,
  TaskDefinitionOfDoneConfirmed,
  TaskAddedToInitiative,
  TaskDependencyAdded,
  TaskDependencyRemoved,
  TaskTakenOutOfInitiative,
  TaskDefinitionOfDoneProposed,
  TaskDefinitionOfDoneSaved,
  TaskHeldAtAllClear,
  TaskMarkedPlanned,
  TaskParked,
  TaskPaused,
  TaskPipelineConfirmed,
  TaskPipelineProposed,
  TaskPlanConfirmed,
  TaskPlanProposed,
  TaskPlanSaved,
  TaskArchived,
  TaskMovedToProject,
  TaskPriorityChanged,
  TaskRestored,
  TaskDescriptionChanged,
  TaskCommitMessageChanged,
  TaskCheckYourselfChanged,
  TaskBranchDeleted,
  TaskPullRequestEnded,
  TaskPullRequestReopened,
  TaskTitleChanged,
  TaskKindChanged,
  TaskTargetBranchChanged,
  TaskBugDetailsChanged,
  TaskAutoModeMerged,
  TaskAutoModeSet,
  TaskEngineOverrideSet,
  TaskInitiativeAutoModeChanged,
  TaskInitiativeEngineOverrideChanged,
  TaskTagsChanged,
  TaskReordered,
  TaskResumed,
  TaskStarted,
  TaskStateChanged,
  TaskStopped,
  TaskWentOnOnStandIn,
} from "../../domain/task-events.js";
import { toOwnerResponse } from "../http/work-responses.js";

type WebEventOf<Type extends WorkWebEvent["type"]> = Omit<
  Extract<WorkWebEvent, { type: Type }>,
  "occurredAt"
>;

const dropReasonsChanged = (): WebEventOf<"drop-reasons.changed"> => ({
  type: "drop-reasons.changed",
});

/** Every Work event reaches the web, naming what changed, so an open page refetches it. */
@Injectable()
export class WorkWebEvents implements OnModuleInit {
  constructor(private readonly forwarding: WebEventForwarding) {}

  onModuleInit(): void {
    this.forwardIdeaEvents();
    this.forwardInitiativeEvents();
    this.forwardTaskEvents();
    this.forwardQueueEvents();
    this.forwardPlanningEvents();
    this.forwardAttachmentEvents();
    this.forwardSavedViewEvents();
    this.forwardSavedDropReasonEvents();
    this.forwarding.forward(
      OfficeWideLimitChanged,
      (): WebEventOf<"office-wide-limit.changed"> => ({ type: "office-wide-limit.changed" }),
    );
    this.forwarding.forward(ArchivePeriodChanged, (): WebEventOf<"archive-period.changed"> => ({
      type: "archive-period.changed",
    }));
    this.forwarding.forward(UsageSettingsChanged, (): WebEventOf<"usage-settings.changed"> => ({
      type: "usage-settings.changed",
    }));
    this.forwarding.forward(AlarmSounded, (): WebEventOf<"fire-alarm.sounded"> => ({
      type: "fire-alarm.sounded",
    }));
    this.forwarding.forward(AllClearGiven, (): WebEventOf<"fire-alarm.all-clear"> => ({
      type: "fire-alarm.all-clear",
    }));
  }

  private forwardIdeaEvents(): void {
    this.forwarding.forward(IdeaCaptured, (event): WebEventOf<"idea.captured"> => ({
      type: "idea.captured",
      ideaId: event.idea.id,
    }));
    this.forwarding.forward(IdeaEdited, (event): WebEventOf<"idea.edited"> => ({
      type: "idea.edited",
      ideaId: event.ideaId,
    }));
    this.forwarding.forward(IdeaShaped, (event): WebEventOf<"idea.shaped"> => ({
      type: "idea.shaped",
      ideaId: event.ideaId,
      taskId: event.taskId,
    }));
    this.forwarding.forward(
      IdeaShapedIntoInitiative,
      (event): WebEventOf<"idea.shaped-into-initiative"> => ({
        type: "idea.shaped-into-initiative",
        ideaId: event.ideaId,
        initiativeId: event.initiativeId,
      }),
    );
    this.forwarding.forward(IdeaDropped, (event): WebEventOf<"idea.dropped"> => ({
      type: "idea.dropped",
      ideaId: event.ideaId,
    }));
    this.forwarding.forward(IdeaRestored, (event): WebEventOf<"idea.restored"> => ({
      type: "idea.restored",
      ideaId: event.ideaId,
    }));
    this.forwardWaitEvents();
    this.forwarding.forward(RoadmapChanged, (event): WebEventOf<"roadmap.changed"> => ({
      type: "roadmap.changed",
      roadmapId: event.roadmapId,
    }));
  }

  /** A wait added or removed, or moved or removed by shaping: each record whose waits changed. */
  private forwardWaitEvents(): void {
    for (const added of [WaitAdded, WaitRemoved]) {
      this.forwarding.forward(added, (event): WebEventOf<"wait.changed"> => ({
        type: "wait.changed",
        recordIds: [event.waiting.id, event.waitsFor.id],
      }));
    }
    this.forwarding.forward(WaitsChangedOnShaping, (event): WebEventOf<"wait.changed"> => ({
      type: "wait.changed",
      recordIds: [...event.recordIds],
    }));
  }

  private forwardInitiativeEvents(): void {
    this.forwarding.forward(InitiativeCreated, (event): WebEventOf<"initiative.created"> => ({
      type: "initiative.created",
      initiativeId: event.initiative.id,
    }));
    this.forwarding.forward(
      InitiativeStateChanged,
      (event): WebEventOf<"initiative.state-changed"> => ({
        type: "initiative.state-changed",
        initiativeId: event.initiativeId,
        from: event.from,
        to: event.to,
      }),
    );
    this.forwarding.forward(
      InitiativeOutcomeWritten,
      (event): WebEventOf<"initiative.outcome-written"> => ({
        type: "initiative.outcome-written",
        initiativeId: event.initiativeId,
      }),
    );
    this.forwarding.forward(
      InitiativePipelineChosen,
      (event): WebEventOf<"initiative.pipeline-chosen"> => ({
        type: "initiative.pipeline-chosen",
        initiativeId: event.initiativeId,
      }),
    );
    this.forwarding.forward(
      InitiativeAutoModeSet,
      (event): WebEventOf<"initiative.auto-mode-set"> => ({
        type: "initiative.auto-mode-set",
        initiativeId: event.initiativeId,
      }),
    );
    this.forwarding.forward(
      InitiativeEngineOverrideSet,
      (event): WebEventOf<"initiative.engine-override-set"> => ({
        type: "initiative.engine-override-set",
        initiativeId: event.initiativeId,
      }),
    );
    this.forwarding.forward(
      InitiativePipelinesSet,
      (event): WebEventOf<"initiative.pipelines-set"> => ({
        type: "initiative.pipelines-set",
        initiativeId: event.initiativeId,
      }),
    );
    this.forwarding.forward(
      InitiativeShortNameWritten,
      (event): WebEventOf<"initiative.short-name-written"> => ({
        type: "initiative.short-name-written",
        initiativeId: event.initiativeId,
      }),
    );
    this.forwarding.forward(
      InitiativeBranchMade,
      (event): WebEventOf<"initiative.branch-made"> => ({
        type: "initiative.branch-made",
        initiativeId: event.initiativeId,
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(
      InitiativeBranchDeleted,
      (event): WebEventOf<"initiative.branch-deleted"> => ({
        type: "initiative.branch-deleted",
        initiativeId: event.initiativeId,
        projectId: event.projectId,
      }),
    );
    this.forwarding.forward(TaskBranchDeleted, (event): WebEventOf<"task.branch-deleted"> => ({
      type: "task.branch-deleted",
      taskId: event.taskId,
    }));
    this.forwarding.forward(InitiativeArchived, (event): WebEventOf<"initiative.archived"> => ({
      type: "initiative.archived",
      initiativeId: event.initiativeId,
    }));
    this.forwarding.forward(InitiativeRestored, (event): WebEventOf<"initiative.restored"> => ({
      type: "initiative.restored",
      initiativeId: event.initiativeId,
    }));
    this.forwarding.forward(InitiativePaused, (event): WebEventOf<"initiative.paused"> => ({
      type: "initiative.paused",
      initiativeId: event.initiativeId,
    }));
    this.forwarding.forward(InitiativeResumed, (event): WebEventOf<"initiative.resumed"> => ({
      type: "initiative.resumed",
      initiativeId: event.initiativeId,
    }));
    this.forwarding.forward(
      InitiativePlanningStarted,
      (event): WebEventOf<"initiative.planning-started"> => ({
        type: "initiative.planning-started",
        initiativeId: event.initiativeId,
        threadId: event.threadId,
      }),
    );
  }

  private forwardTaskEvents(): void {
    this.forwarding.forward(TaskCreated, (event): WebEventOf<"task.created"> => ({
      type: "task.created",
      taskId: event.task.id,
    }));
    this.forwarding.forward(TaskDiscarded, (event): WebEventOf<"task.discarded"> => ({
      type: "task.discarded",
      taskId: event.taskId,
    }));
    this.forwarding.forward(TaskStateChanged, (event): WebEventOf<"task.state-changed"> => ({
      type: "task.state-changed",
      taskId: event.taskId,
      from: event.from,
      to: event.to,
    }));
    this.forwarding.forward(TaskStarted, (event): WebEventOf<"task.started"> => ({
      type: "task.started",
      taskId: event.taskId,
    }));
    this.forwarding.forward(TaskPaused, (event): WebEventOf<"task.paused"> => ({
      type: "task.paused",
      taskId: event.taskId,
    }));
    this.forwarding.forward(TaskParked, (event): WebEventOf<"task.parked"> => ({
      type: "task.parked",
      taskId: event.taskId,
    }));
    // Held at the all clear: still Paused, now as the user's own Pause.
    this.forwarding.forward(TaskHeldAtAllClear, (event): WebEventOf<"task.paused"> => ({
      type: "task.paused",
      taskId: event.taskId,
    }));
    this.forwarding.forward(TaskStopped, (event): WebEventOf<"task.stopped"> => ({
      type: "task.stopped",
      taskId: event.taskId,
    }));
    this.forwarding.forward(TaskAutoModeMerged, (event): WebEventOf<"task.auto-mode-merged"> => ({
      type: "task.auto-mode-merged",
      taskId: event.taskId,
    }));
    this.forwarding.forward(TaskResumed, (event): WebEventOf<"task.resumed"> => ({
      type: "task.resumed",
      taskId: event.taskId,
    }));
    this.forwarding.forward(
      TaskWentOnOnStandIn,
      (event): WebEventOf<"task.went-on-on-stand-in"> => ({
        type: "task.went-on-on-stand-in",
        taskId: event.taskId,
      }),
    );
    this.forwarding.forward(TaskMarkedPlanned, (event): WebEventOf<"task.marked-planned"> => ({
      type: "task.marked-planned",
      taskId: event.taskId,
    }));
    this.forwarding.forward(TaskArchived, (event): WebEventOf<"task.archived"> => ({
      type: "task.archived",
      taskId: event.taskId,
    }));
    this.forwarding.forward(TaskRestored, (event): WebEventOf<"task.restored"> => ({
      type: "task.restored",
      taskId: event.taskId,
    }));
    this.forwarding.forward(TaskPriorityChanged, (event): WebEventOf<"task.priority-changed"> => ({
      type: "task.priority-changed",
      taskId: event.taskId,
    }));
    this.forwarding.forward(TaskTitleChanged, (event): WebEventOf<"task.title-changed"> => ({
      type: "task.title-changed",
      taskId: event.taskId,
    }));
    this.forwarding.forward(
      TaskEngineOverrideSet,
      (event): WebEventOf<"task.engine-override-set"> => ({
        type: "task.engine-override-set",
        taskId: event.taskId,
      }),
    );
    this.forwarding.forward(TaskAutoModeSet, (event): WebEventOf<"task.auto-mode-set"> => ({
      type: "task.auto-mode-set",
      taskId: event.taskId,
    }));
    this.forwarding.forward(
      TaskInitiativeAutoModeChanged,
      (event): WebEventOf<"task.auto-mode-set"> => ({
        type: "task.auto-mode-set",
        taskId: event.taskId,
      }),
    );
    this.forwarding.forward(
      TaskInitiativeEngineOverrideChanged,
      (event): WebEventOf<"task.engine-override-set"> => ({
        type: "task.engine-override-set",
        taskId: event.taskId,
      }),
    );
    this.forwarding.forward(TaskKindChanged, (event): WebEventOf<"task.kind-changed"> => ({
      type: "task.kind-changed",
      taskId: event.taskId,
    }));
    this.forwarding.forward(
      TaskTargetBranchChanged,
      (event): WebEventOf<"task.target-branch-changed"> => ({
        type: "task.target-branch-changed",
        taskId: event.taskId,
      }),
    );
    this.forwarding.forward(
      TaskBugDetailsChanged,
      (event): WebEventOf<"task.bug-details-changed"> => ({
        type: "task.bug-details-changed",
        taskId: event.taskId,
      }),
    );
    this.forwarding.forward(
      TaskDescriptionChanged,
      (event): WebEventOf<"task.description-changed"> => ({
        type: "task.description-changed",
        taskId: event.taskId,
      }),
    );
    this.forwarding.forward(
      TaskCommitMessageChanged,
      (event): WebEventOf<"task.commit-message-changed"> => ({
        type: "task.commit-message-changed",
        taskId: event.taskId,
      }),
    );
    this.forwarding.forward(
      TaskCheckYourselfChanged,
      (event): WebEventOf<"task.check-yourself-changed"> => ({
        type: "task.check-yourself-changed",
        taskId: event.taskId,
      }),
    );
    this.forwarding.forward(
      TaskPullRequestEnded,
      (event): WebEventOf<"task.pull-request-end-changed"> => ({
        type: "task.pull-request-end-changed",
        taskId: event.taskId,
      }),
    );
    this.forwarding.forward(
      TaskPullRequestReopened,
      (event): WebEventOf<"task.pull-request-end-changed"> => ({
        type: "task.pull-request-end-changed",
        taskId: event.taskId,
      }),
    );
    this.forwarding.forward(TaskTagsChanged, (event): WebEventOf<"task.tags-changed"> => ({
      type: "task.tags-changed",
      taskId: event.taskId,
    }));
    this.forwarding.forward(TaskReordered, (event): WebEventOf<"task.reordered"> => ({
      type: "task.reordered",
      taskId: event.taskId,
    }));
    this.forwarding.forward(TaskDependencyAdded, (event): WebEventOf<"task.dependency-added"> => ({
      type: "task.dependency-added",
      taskId: event.taskId,
      blockerId: event.blockerId,
    }));
    this.forwarding.forward(
      TaskDependencyRemoved,
      (event): WebEventOf<"task.dependency-removed"> => ({
        type: "task.dependency-removed",
        taskId: event.taskId,
        blockerId: event.blockerId,
      }),
    );
    this.forwarding.forward(
      TaskAddedToInitiative,
      (event): WebEventOf<"task.added-to-initiative"> => ({
        type: "task.added-to-initiative",
        taskId: event.taskId,
        initiativeId: event.initiativeId,
      }),
    );
    this.forwarding.forward(
      TaskTakenOutOfInitiative,
      (event): WebEventOf<"task.taken-out-of-initiative"> => ({
        type: "task.taken-out-of-initiative",
        taskId: event.taskId,
        initiativeId: event.initiativeId,
      }),
    );
  }

  private forwardQueueEvents(): void {
    this.forwarding.forward(TaskQueued, (event): WebEventOf<"task.queued"> => ({
      type: "task.queued",
      taskId: event.taskId,
    }));
    this.forwarding.forward(TaskLeftQueue, (event): WebEventOf<"task.left-queue"> => ({
      type: "task.left-queue",
      taskId: event.taskId,
      why: event.why,
      refusals: [...event.refusals],
    }));
    this.forwarding.forward(
      TaskQueueReasonsChanged,
      (event): WebEventOf<"task.queue-reasons-changed"> => ({
        type: "task.queue-reasons-changed",
        taskId: event.taskId,
      }),
    );
    this.forwarding.forward(QueueOrderChanged, (): WebEventOf<"queue.order-changed"> => ({
      type: "queue.order-changed",
    }));
  }

  private forwardPlanningEvents(): void {
    this.forwarding.forward(TaskPlanProposed, (event): WebEventOf<"task.plan-proposed"> => ({
      type: "task.plan-proposed",
      taskId: event.taskId,
    }));
    this.forwarding.forward(TaskMovedToProject, (event): WebEventOf<"task.moved-to-project"> => ({
      type: "task.moved-to-project",
      taskId: event.taskId,
      fromProjectId: event.fromProjectId,
      toProjectId: event.toProjectId,
    }));
    this.forwarding.forward(TaskPlanSaved, (event): WebEventOf<"task.plan-saved"> => ({
      type: "task.plan-saved",
      taskId: event.taskId,
    }));
    this.forwarding.forward(TaskPlanConfirmed, (event): WebEventOf<"task.plan-confirmed"> => ({
      type: "task.plan-confirmed",
      taskId: event.taskId,
    }));
    this.forwarding.forward(
      TaskDefinitionOfDoneProposed,
      (event): WebEventOf<"task.definition-of-done-proposed"> => ({
        type: "task.definition-of-done-proposed",
        taskId: event.taskId,
      }),
    );
    this.forwarding.forward(
      TaskDefinitionOfDoneSaved,
      (event): WebEventOf<"task.definition-of-done-saved"> => ({
        type: "task.definition-of-done-saved",
        taskId: event.taskId,
      }),
    );
    this.forwarding.forward(
      TaskDefinitionOfDoneConfirmed,
      (event): WebEventOf<"task.definition-of-done-confirmed"> => ({
        type: "task.definition-of-done-confirmed",
        taskId: event.taskId,
      }),
    );
    this.forwarding.forward(
      TaskPipelineProposed,
      (event): WebEventOf<"task.pipeline-proposed"> => ({
        type: "task.pipeline-proposed",
        taskId: event.taskId,
        pipelineId: event.pipelineId,
      }),
    );
    this.forwarding.forward(
      TaskPipelineConfirmed,
      (event): WebEventOf<"task.pipeline-confirmed"> => ({
        type: "task.pipeline-confirmed",
        taskId: event.taskId,
        pipelineId: event.pipelineId,
      }),
    );
  }

  private forwardSavedViewEvents(): void {
    this.forwarding.forward(SavedViewSaved, (event): WebEventOf<"saved-view.saved"> => ({
      type: "saved-view.saved",
      savedViewId: event.savedView.id,
    }));
    this.forwarding.forward(SavedViewRemoved, (event): WebEventOf<"saved-view.removed"> => ({
      type: "saved-view.removed",
      savedViewId: event.savedViewId,
    }));
  }

  private forwardSavedDropReasonEvents(): void {
    this.forwarding.forward(SavedDropReasonAdded, dropReasonsChanged);
    this.forwarding.forward(SavedDropReasonRenamed, dropReasonsChanged);
    this.forwarding.forward(SavedDropReasonRemoved, dropReasonsChanged);
    this.forwarding.forward(SavedDropReasonUsed, dropReasonsChanged);
  }

  private forwardAttachmentEvents(): void {
    this.forwarding.forward(AttachmentAdded, (event): WebEventOf<"attachment.added"> => ({
      type: "attachment.added",
      attachmentId: event.attachment.id,
      owner: toOwnerResponse(event.attachment.owner),
    }));
    this.forwarding.forward(FilesSpaceLinkAdded, (event): WebEventOf<"attachment.added"> => ({
      type: "attachment.added",
      attachmentId: event.linkId,
      owner: toOwnerResponse(event.owner),
    }));
    this.forwarding.forward(AttachmentReplaced, (event): WebEventOf<"attachment.replaced"> => ({
      type: "attachment.replaced",
      attachmentId: event.attachment.id,
      owner: toOwnerResponse(event.attachment.owner),
    }));
    this.forwarding.forward(AttachmentMoved, (event): WebEventOf<"attachment.moved"> => ({
      type: "attachment.moved",
      attachmentId: event.attachmentId,
      from: toOwnerResponse(event.from),
      to: toOwnerResponse(event.to),
    }));
    this.forwarding.forward(AttachmentRemoved, (event): WebEventOf<"attachment.removed"> => ({
      type: "attachment.removed",
      attachmentId: event.attachmentId,
      owner: toOwnerResponse(event.owner),
    }));
  }
}
