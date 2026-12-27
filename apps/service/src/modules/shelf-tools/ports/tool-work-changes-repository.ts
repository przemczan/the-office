import type { UserMention } from "../domain/shelf-tool.js";
import type { CreateSource, OldestAnswerable, RecordPlace } from "../domain/tool-create.js";
import type {
  NewWorkChange,
  RefusedWorkChange,
  WaitingWorkChange,
  WorkChangeContent,
  WorkChangeEntry,
  WorkChangeKind,
} from "../domain/tool-work-change.js";

/** How many of `records` that aren't refused a tool may have after `since`. */
export interface WorkChangeLimit {
  readonly records: readonly WorkChangeKind[];
  readonly most: number;
  readonly since: Date;
  /** The office day whose tokens the tool must have left; null for what uses none. */
  readonly tokensOf: string | null;
}

export interface WorkChangeAnswer {
  readonly allow: boolean;
  readonly by: UserMention;
  readonly at: Date;
}

/** An ask as it was, once answered. */
export interface AnsweredWorkChange extends CreateSource {
  readonly id: string;
  readonly content: WorkChangeContent;
}

/** The answer to one asked first in the background, which the tool isn't told yet. */
export interface UntoldWorkChange {
  readonly id: string;
  readonly toolId: string;
  readonly causes: readonly string[];
  readonly record: WorkChangeKind;
  /** The Idea or Task it changed, dropped or started, null for none. */
  readonly about: string | null;
  readonly answeredAt: Date;
}

/** The changes, drops and Starts in the tools' records (spec §2.19, "The record"). */
export abstract class ToolWorkChangesRepository {
  /** Adds it unless the tool is at a limit, one at a time per tool. */
  abstract addWithin(
    limit: WorkChangeLimit,
    change: NewWorkChange,
  ): Promise<"added" | "too-many" | "no-tokens">;
  /**
   * Adds the refusal, or counts it on the tool's last one of the same reason, kind and sort of
   * record, or of the kinds in `joined` alone at the limit, when that was after `joinedSince` and
   * no user had answered it.
   */
  abstract refuse(
    refused: RefusedWorkChange,
    joined: readonly WorkChangeKind[],
    joinedSince: Date,
  ): Promise<void>;
  /**
   * Answers one still asked, once: undefined for one answered before, too old, or unknown. One asked
   * in the background and declined is to be told.
   */
  abstract answer(
    toolId: string,
    changeId: string,
    oldest: OldestAnswerable,
    answer: WorkChangeAnswer,
  ): Promise<AnsweredWorkChange | undefined>;
  /** Work made what was taken as made. One a user allowed in the background is to be told. */
  abstract markMade(changeId: string): Promise<void>;
  /** Those taken as made of which neither `markMade` nor `turnToRefused` told the end. */
  abstract unfinished(): Promise<readonly { readonly id: string; readonly toolId: string }[]>;
  /** The answers their tools aren't told yet, the first given first. */
  abstract untold(): Promise<readonly UntoldWorkChange[]>;
  abstract markTold(changeId: string): Promise<void>;
  /**
   * One taken as made that The Office refused after all; it no longer counts toward the limit. One a
   * user allowed in the background is to be told.
   */
  abstract turnToRefused(
    changeId: string,
    refusal: Pick<RefusedWorkChange, "code" | "refusal">,
  ): Promise<void>;
  /** The tool's, newest first, from after `after`. */
  abstract newest(
    toolId: string,
    after: RecordPlace | undefined,
    limit: number,
  ): Promise<readonly WorkChangeEntry[]>;
  /** Those asked first in the background after `since` that still wait, the oldest first; of one tool, or of all. */
  abstract waitingInBackground(since: Date, toolId?: string): Promise<readonly WaitingWorkChange[]>;
  abstract deleteRefusalsBefore(time: Date): Promise<void>;
}
