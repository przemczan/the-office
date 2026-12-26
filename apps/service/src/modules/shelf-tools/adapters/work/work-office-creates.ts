import { Injectable } from "@nestjs/common";
import {
  FireAlarmService,
  IdeaRefused,
  IdeaService,
  TaskRefused,
  TaskService,
} from "../../../work/index.js";
import { ToolCallRefused } from "../../domain/tool-call.js";
import type { CreateContent } from "../../domain/tool-create.js";
import { OfficeCreates, type CreatingTool } from "../../ports/office-creates.js";

@Injectable()
export class WorkOfficeCreates extends OfficeCreates {
  constructor(
    private readonly tasks: TaskService,
    private readonly ideas: IdeaService,
    private readonly fireAlarm: FireAlarmService,
  ) {
    super();
  }

  async isStoppedByAlarm(): Promise<boolean> {
    const alarm = await this.fireAlarm.read();
    return alarm.on && alarm.way === "asap";
  }

  problems(content: CreateContent): readonly string[] {
    return content.record === "idea"
      ? this.ideas.problemsOf(ideaOf(content))
      : this.tasks.problemsOf(content);
  }

  async create(
    content: CreateContent,
    recordId: string,
    { toolId, name, version, openedBy }: CreatingTool,
  ): Promise<void> {
    const creator = { kind: "tool", tool: { toolId, name, version }, openedBy } as const;
    try {
      if (content.record === "idea") {
        await this.ideas.capture(ideaOf(content), creator, undefined, recordId);
      } else {
        await this.tasks.create(content, creator, undefined, {}, recordId);
      }
    } catch (error) {
      if (error instanceof IdeaRefused || error instanceof TaskRefused) {
        throw new ToolCallRefused("wrong-call", error.message);
      }
      throw error;
    }
  }
}

function ideaOf({ title, notes, projectId }: Extract<CreateContent, { readonly record: "idea" }>) {
  return { title, notes, projectId: projectId ?? undefined };
}
