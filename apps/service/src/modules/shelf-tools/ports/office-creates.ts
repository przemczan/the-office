import type { UserMention } from "../domain/shelf-tool.js";
import type { CreateContent } from "../domain/tool-create.js";

/** The tool a record is made by, as its History names it. */
export interface CreatingTool {
  readonly toolId: string;
  readonly name: string;
  readonly version: number;
  /** Null for one that ran in the background. */
  readonly openedBy: UserMention | null;
}

/** Work, as a tool's creates reach it: the services and rules a user's own go through. */
export abstract class OfficeCreates {
  /** Whether the fire alarm refuses every create now. */
  abstract isStoppedByAlarm(): Promise<boolean>;
  /** What is wrong with the content, its Project aside. */
  abstract problems(content: CreateContent): readonly string[];
  /** Makes the record under the id given; throws `ToolCallRefused` when a rule of Work's refuses it. */
  abstract create(content: CreateContent, recordId: string, by: CreatingTool): Promise<void>;
}
