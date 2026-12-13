import { Injectable } from "@nestjs/common";
import { NEW_ROADMAP_SUBJECT_ID, type OfficeActionSubject } from "@the-office/contracts";
import type { OfficeActionSubjectSnapshot } from "../../../engine/index.js";
import { IdeaService } from "../../application/idea-service.js";
import { InitiativeService } from "../../application/initiative-service.js";
import { RoadmapService } from "../../application/roadmap-service.js";
import type { Roadmap } from "../../domain/roadmap.js";
import { TaskService } from "../../application/task-service.js";

/**
 * The records Work's Office actions act on, as a Proposal reads them (`officeActionDraft`): what
 * each action's handler decides by (a Task's state, whether it is archived) and the value of each
 * field an action writes. A Proposal's fingerprint is made of these, so a change to any of them
 * since the draft is a change to the subject.
 */
@Injectable()
export class WorkSubjectSnapshots {
  constructor(
    private readonly tasks: TaskService,
    private readonly initiatives: InitiativeService,
    private readonly ideas: IdeaService,
    private readonly roadmaps: RoadmapService,
  ) {}

  async of({ kind, id }: OfficeActionSubject): Promise<OfficeActionSubjectSnapshot> {
    switch (kind) {
      case "task": {
        const task = await this.tasks.read(id);
        return {
          title: task.title,
          decidedBy: { state: task.state, archived: task.archivedAt !== undefined },
          values: {
            title: task.title,
            description: task.description,
            kind: task.kind,
            priority: task.priority,
            plan: task.plan,
            definitionOfDone: task.definitionOfDone,
            projectId: task.projectId,
            pipelineId: task.pipelineId,
          },
        };
      }
      case "initiative": {
        const initiative = await this.initiatives.read(id);
        return {
          title: initiative.name,
          decidedBy: { state: initiative.state, archived: initiative.archivedAt !== undefined },
          values: {
            outcome: initiative.outcome,
            shortName: initiative.shortName,
            engineId: initiative.engineOverride,
          },
        };
      }
      case "idea": {
        const idea = await this.ideas.read(id);
        return {
          title: idea.title,
          decidedBy: { state: idea.state },
          values: { title: idea.title, notes: idea.notes, projectId: idea.projectId },
        };
      }
      case "roadmap":
        if (id === NEW_ROADMAP_SUBJECT_ID)
          return { title: "A new Roadmap", decidedBy: {}, values: {} };
        return roadmapSnapshot(await this.roadmaps.find(id));
      case "roadmap-item": {
        // The Roadmap holding the Idea or Initiative, which taking it out changes.
        const holder = await this.roadmaps.holderOf(id);
        return holder ? roadmapSnapshot(holder) : { title: id, decidedBy: {}, values: {} };
      }
      case "office-setting":
        return { title: "The fire alarm", decidedBy: {}, values: {} };
      default:
        // A record Work keeps no title of, such as a saved view named by its id.
        return { title: id, decidedBy: {}, values: {} };
    }
  }
}

function roadmapSnapshot(roadmap: Roadmap): OfficeActionSubjectSnapshot {
  return {
    title: roadmap.name,
    decidedBy: { archived: roadmap.archivedAt !== undefined },
    values: { name: roadmap.name, goal: roadmap.goal, projectIds: [...roadmap.projectIds] },
  };
}
