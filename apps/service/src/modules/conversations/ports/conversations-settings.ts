import type { StageContextLimits } from "../domain/stage-context-limits.js";

/** The Office settings Conversations reads; Settings edits them. */
export abstract class ConversationsSettings {
  /** In tokens; the default until Settings saves one. */
  abstract sizeThreshold(): Promise<number>;

  abstract changeSizeThreshold(sizeThreshold: number): Promise<void>;

  /** The Office defaults of every Agent Stage's context limits; the defaults until Settings saves. */
  abstract stageContextLimits(): Promise<StageContextLimits>;

  abstract changeStageContextLimits(limits: StageContextLimits): Promise<void>;

  /** Whether people may answer with drawn parts in chats; off until Settings switches it on. */
  abstract drawnParts(): Promise<boolean>;

  abstract changeDrawnParts(drawnParts: boolean): Promise<void>;
}
