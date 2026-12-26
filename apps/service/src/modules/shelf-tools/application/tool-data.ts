import { Injectable, type OnModuleInit } from "@nestjs/common";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { oldestCopyKept, type SavedData, type StoredValue } from "../domain/saved-data.js";
import { ShelfToolNotFound, ShelfToolRefused } from "../domain/shelf-tool-refused.js";
import { SavedDataRepository } from "../ports/saved-data-repository.js";
import { ShelfTools } from "./shelf-tools.js";

export const DATA_COPIES_SWEEP = "delete old copies of the tools' saved data";

/** What the Data tab reads of a tool's saved data, and the end of its old copies. */
@Injectable()
export class ToolData implements OnModuleInit {
  constructor(
    private readonly tools: ShelfTools,
    private readonly repository: SavedDataRepository,
    private readonly schedule: Schedule,
  ) {}

  onModuleInit(): void {
    this.schedule.daily(DATA_COPIES_SWEEP, () =>
      this.repository.deleteCopiesTakenBefore(oldestCopyKept(this.schedule.now())),
    );
  }

  async saved(toolId: string): Promise<SavedData> {
    await this.tools.get(toolId);
    const saved = await this.repository.saved(toolId);
    if (!saved) throw new ShelfToolNotFound(toolId);
    return saved;
  }

  /** The values as one JSON object by name. */
  async valuesJson(toolId: string): Promise<string> {
    await this.tools.get(toolId);
    return objectJson(await this.repository.valuesNow(toolId));
  }

  async copyJson(toolId: string, copyId: string): Promise<string> {
    await this.tools.get(toolId);
    const values = await this.repository.copyValues(toolId, copyId);
    if (!values) throw new ShelfToolRefused(["This copy isn't kept any more."]);
    return objectJson(values);
  }
}

function objectJson(values: readonly StoredValue[]): string {
  return `{${values.map(({ name, json }) => `\n${JSON.stringify(name)}: ${json}`).join(",")}\n}\n`;
}
