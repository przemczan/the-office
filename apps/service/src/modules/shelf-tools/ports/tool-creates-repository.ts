import type { UserMention } from "../domain/shelf-tool.js";
import type {
  CreateContent,
  CreatedRecord,
  CreateSource,
  NewToolCreate,
  OldestAnswerable,
  RecordPlace,
  RefusedCreate,
  ToolCreateEntry,
  WaitingCreate,
} from "../domain/tool-create.js";

/** How many creates that aren't refused a tool may have after `since`. */
export interface CreateLimit {
  readonly creates: number;
  readonly since: Date;
}

/** The user's answer to a create asked first: `recordId` is the id its record will have, null for don't. */
export interface CreateAnswer {
  readonly recordId: string | null;
  readonly by: UserMention;
  readonly at: Date;
}

/** An ask as it was, once answered. */
export interface AnsweredCreate extends CreateSource {
  readonly id: string;
  readonly content: CreateContent;
}

/** A create told to be made, of which nobody knows whether it was. */
export interface UnfinishedCreate {
  readonly id: string;
  readonly toolId: string;
  readonly record: CreatedRecord;
  /** The id its record would have. */
  readonly recordId: string;
}

/** The answer to a create asked first in the background, which the tool isn't told yet. */
export interface UntoldCreate {
  readonly id: string;
  readonly toolId: string;
  readonly causes: readonly string[];
  /** Null when none was made. */
  readonly created: string | null;
  readonly answeredAt: Date;
}

/** The creates in the tools' records (spec §2.19, "The record"). */
export abstract class ToolCreatesRepository {
  /** Adds the create unless the tool is at its limit, one at a time per tool; whether it did. */
  abstract addWithin(limit: CreateLimit, create: NewToolCreate): Promise<boolean>;
  /**
   * Adds the refusal, or counts it on the tool's last one of the same reason, and the same
   * record but for the limit, when that was after `joinedSince` and no user had answered it;
   * whether it is a new one.
   */
  abstract refuse(refused: RefusedCreate, joinedSince: Date): Promise<boolean>;
  /**
   * Answers a create still asked, once: undefined for one answered before, asked before the
   * oldest answerable, or unknown. One asked in the background and declined is to be told.
   */
  abstract answer(
    toolId: string,
    createId: string,
    oldest: OldestAnswerable,
    answer: CreateAnswer,
  ): Promise<AnsweredCreate | undefined>;
  /** Work made what was taken as made. One a user allowed in the background is to be told. */
  abstract markMade(createId: string): Promise<void>;
  /** Those taken as made of which neither `markMade` nor `turnToRefused` told the end. */
  abstract unfinished(): Promise<readonly UnfinishedCreate[]>;
  /** The answers their tools aren't told yet, the first given first. */
  abstract untold(): Promise<readonly UntoldCreate[]>;
  abstract markTold(createId: string): Promise<void>;
  /**
   * A create taken as made that The Office refused after all; it no longer counts toward the limit.
   * One a user allowed in the background is to be told.
   */
  abstract turnToRefused(
    createId: string,
    refusal: Pick<RefusedCreate, "code" | "refusal">,
  ): Promise<void>;
  /** The tool's creates, newest first, from after `after`. */
  abstract newest(
    toolId: string,
    after: RecordPlace | undefined,
    limit: number,
  ): Promise<readonly ToolCreateEntry[]>;
  /** The creates asked first in the background after `since` that still wait, the oldest first; of one tool, or of all. */
  abstract waitingInBackground(since: Date, toolId?: string): Promise<readonly WaitingCreate[]>;
  /** The tools an Idea or a Task came from: the one that created it, and those behind that. */
  abstract causesOf(recordId: string): Promise<readonly string[]>;
  abstract deleteRefusalsBefore(time: Date): Promise<void>;
}
