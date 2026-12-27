import { Injectable } from "@nestjs/common";
import {
  ChangedSince,
  FireAlarmService,
  IdeaRefused,
  IdeaService,
  StartService,
  TaskRefused,
  TaskService,
  type ToolCreator,
} from "../../../work/index.js";
import { ToolCallRefused } from "../../domain/tool-call.js";
import type { WorkChangeContent, WorkChangeKind } from "../../domain/tool-work-change.js";
import type { CreatingTool } from "../../ports/office-creates.js";
import { OfficeWorkChanges } from "../../ports/office-work-changes.js";

@Injectable()
export class WorkOfficeWorkChanges extends OfficeWorkChanges {
  constructor(
    private readonly tasks: TaskService,
    private readonly ideas: IdeaService,
    private readonly starts: StartService,
    private readonly fireAlarm: FireAlarmService,
  ) {
    super();
  }

  async isStoppedByAlarm(record: WorkChangeKind): Promise<boolean> {
    const alarm = await this.fireAlarm.read();
    return alarm.on && (record === "start" || alarm.way === "asap");
  }

  check(content: WorkChangeContent, tool: CreatingTool): Promise<void> {
    const { id } = content;
    const by = creatorOf(tool);
    return asToolRefusals(async () => {
      if (content.record === "start") {
        const { state } = await this.tasks.read(id);
        if (state !== "ready") throw new TaskRefused(["A tool starts only a Task that is Ready."]);
      } else if (content.record === "drop") {
        await (content.of === "task" ? this.tasks : this.ideas).checkDropByTool(id, by);
      } else if (content.of === "task") {
        await this.tasks.checkChangeByTool(id, content.change, by);
      } else {
        await this.ideas.checkChangeByTool(id, content.change, by);
      }
    });
  }

  make(content: WorkChangeContent, tool: CreatingTool): Promise<void> {
    const { id } = content;
    const by = creatorOf(tool);
    return asToolRefusals(async () => {
      if (content.record === "start") {
        await this.starts.start(id, { onOverlap: undefined }, by);
      } else if (content.record === "drop") {
        await (content.of === "task" ? this.tasks : this.ideas).dropByTool(id, by);
      } else if (content.of === "task") {
        await this.tasks.changeByTool(id, content.change, by);
      } else {
        await this.ideas.changeByTool(id, content.change, by);
      }
    });
  }
}

function creatorOf({ toolId, name, version, openedBy }: CreatingTool): ToolCreator {
  return { kind: "tool", tool: { toolId, name, version }, openedBy };
}

async function asToolRefusals(work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    if (error instanceof ChangedSince) throw new ToolCallRefused("changed-since", error.message);
    if (error instanceof TaskRefused || error instanceof IdeaRefused) {
      throw new ToolCallRefused("wrong-call", error.message);
    }
    throw error;
  }
}
