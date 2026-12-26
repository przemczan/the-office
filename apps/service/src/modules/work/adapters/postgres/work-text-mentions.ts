import { and, eq, isNull, or } from "drizzle-orm";
import type { DomainEvent } from "../../../../platform/events/domain-event.js";
import type { Creator } from "../../domain/author.js";
import type { FilesSpaceAddress } from "../../domain/files-space-links.js";
import {
  authorOfCause,
  mentionChanges,
  type MentioningText,
  type WorkMention,
} from "../../domain/files-space-mentions.js";
import type { Idea } from "../../domain/idea.js";
import type { Initiative } from "../../domain/initiative.js";
import type { EditedField, RecordEdit } from "../../domain/record-edits.js";
import type { StateChange } from "../../domain/state-change.js";
import type { Task } from "../../domain/task.js";
import { workFilesSpaceMentions } from "./files-space-links.schema.js";
import { toCreatorRow } from "./author-rows.js";
import type { Transaction } from "./work-rows.js";

// The Mentions of Files space entries in a Task's Description and Plan, an Idea's notes and an
// Initiative's outcome, kept in the transaction that writes the text (spec §2.17, "Where files and
// folders are linked"). A write that leaves a text as it was costs no query.

/** A change of a record as its repository saves it: the edits it keeps and when it was made. */
interface SavedChange {
  readonly event: DomainEvent;
  readonly edits?: readonly RecordEdit[];
  readonly stateChange?: StateChange;
}

/** Keeps the Mentions of the Task's Description and Plan a change wrote. */
export async function keepTaskMentions(
  transaction: Transaction,
  before: Task,
  changed: SavedChange & { readonly task: Task },
): Promise<void> {
  const after = changed.task;
  for (const [field, kind] of TASK_TEXTS) {
    await keepChangedText(transaction, { kind, recordId: after.id }, field, changed, {
      before: before[field],
      after: after[field],
      createdBy: after.createdBy,
    });
  }
}

/** Keeps the Mentions of a new Task's Description and Plan, made by whoever created it. */
export async function keepNewTaskMentions(transaction: Transaction, task: Task): Promise<void> {
  await keepNewText(
    transaction,
    { kind: "description", recordId: task.id },
    task.description,
    task.createdBy,
    task.createdAt,
  );
  await keepNewText(
    transaction,
    { kind: "plan", recordId: task.id },
    task.plan,
    task.createdBy,
    task.createdAt,
  );
}

/** Keeps the Mentions of the Idea's notes a change wrote. */
export async function keepIdeaMentions(
  transaction: Transaction,
  before: Idea,
  changed: SavedChange & { readonly idea: Idea },
): Promise<void> {
  await keepChangedText(
    transaction,
    { kind: "idea-notes", recordId: before.id },
    "notes",
    changed,
    {
      before: before.notes,
      after: changed.idea.notes,
      createdBy: changed.idea.capturedBy,
    },
  );
}

/** Keeps the Mentions of a new Idea's notes, made by whoever captured it. */
export async function keepNewIdeaMentions(transaction: Transaction, idea: Idea): Promise<void> {
  await keepNewText(
    transaction,
    { kind: "idea-notes", recordId: idea.id },
    idea.notes,
    idea.capturedBy,
    idea.capturedAt,
  );
}

/** Keeps the Mentions of the Initiative's outcome a change wrote. */
export async function keepInitiativeMentions(
  transaction: Transaction,
  before: Initiative,
  changed: SavedChange & { readonly initiative: Initiative },
): Promise<void> {
  await keepChangedText(
    transaction,
    { kind: "initiative-outcome", recordId: before.id },
    "outcome",
    changed,
    {
      before: before.outcome,
      after: changed.initiative.outcome,
      createdBy: changed.initiative.createdBy,
    },
  );
}

/** Keeps the Mentions of a new Initiative's outcome, made by whoever created it. */
export async function keepNewInitiativeMentions(
  transaction: Transaction,
  initiative: Initiative,
): Promise<void> {
  await keepNewText(
    transaction,
    { kind: "initiative-outcome", recordId: initiative.id },
    initiative.outcome,
    initiative.createdBy,
    initiative.createdAt,
  );
}

/**
 * Keeps the Mentions of a record's text as it is written: the entries it no longer mentions leave,
 * those it newly mentions join, made `by` at `at`, and those still mentioned keep who mentioned
 * them first. A Handover note's are kept by Stage run instead.
 */
export async function keepTextMentions(
  transaction: Transaction,
  text: Omit<MentioningText, "stageRunId">,
  written: string,
  by: Creator,
  at: Date,
): Promise<void> {
  const ofText = and(
    eq(workFilesSpaceMentions.recordKind, text.kind),
    eq(workFilesSpaceMentions.recordId, text.recordId),
    isNull(workFilesSpaceMentions.stageRunId),
  );
  const kept = await transaction
    .select({
      filesSpaceId: workFilesSpaceMentions.filesSpaceId,
      entryId: workFilesSpaceMentions.entryId,
    })
    .from(workFilesSpaceMentions)
    .where(ofText);
  const { added, removed } = mentionChanges(kept, written);
  if (removed.length > 0) {
    await transaction
      .delete(workFilesSpaceMentions)
      .where(and(ofText, or(...removed.map(sameAddress))));
  }
  if (added.length > 0) {
    await transaction
      .insert(workFilesSpaceMentions)
      .values(
        added.map((address) => mentionRow({ ...address, text, mentionedBy: by, mentionedAt: at })),
      );
  }
}

/** A Mention as its row keeps it. */
export function mentionRow({
  filesSpaceId,
  entryId,
  text,
  mentionedBy,
  mentionedAt,
}: WorkMention): typeof workFilesSpaceMentions.$inferInsert {
  return {
    recordKind: text.kind,
    recordId: text.recordId,
    stageRunId: text.stageRunId ?? null,
    filesSpaceId,
    entryId,
    mentionedBy: toCreatorRow(mentionedBy),
    mentionedAt,
  };
}

const TASK_TEXTS = [
  ["description", "description"],
  ["plan", "plan"],
] as const satisfies readonly (readonly [EditedField, MentioningText["kind"]])[];

/**
 * The text's Mentions when the change wrote it: its value differs, or the change keeps an edit of
 * it. Made by the edit's Author, else the move's, else whoever created the record.
 */
async function keepChangedText(
  transaction: Transaction,
  text: Omit<MentioningText, "stageRunId">,
  field: EditedField,
  changed: SavedChange,
  {
    before,
    after,
    createdBy,
  }: { readonly before: string; readonly after: string; readonly createdBy: Creator },
): Promise<void> {
  const edit = changed.edits?.find((each) => each.field === field);
  if (before === after && edit === undefined) return;
  const by = authorOfCause(edit?.by) ?? authorOfCause(changed.stateChange?.by) ?? createdBy;
  await keepTextMentions(transaction, text, after, by, edit?.at ?? changed.event.occurredAt);
}

/** A new record's text's Mentions; no query for a text that mentions nothing. */
async function keepNewText(
  transaction: Transaction,
  text: Omit<MentioningText, "stageRunId">,
  written: string,
  by: Creator,
  at: Date,
): Promise<void> {
  if (!written.includes("/files-spaces/")) return;
  await keepTextMentions(transaction, text, written, by, at);
}

function sameAddress({ filesSpaceId, entryId }: FilesSpaceAddress) {
  return and(
    eq(workFilesSpaceMentions.filesSpaceId, filesSpaceId),
    eq(workFilesSpaceMentions.entryId, entryId),
  );
}
