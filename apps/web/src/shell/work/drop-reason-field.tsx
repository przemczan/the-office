import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DROP_REASON_WORDS_MAX,
  SAVED_DROP_REASONS_MAX,
  type DropReason,
  type SavedDropReason,
  type TaskSummary,
} from "@the-office/contracts";
import {
  Button,
  Field,
  Icon,
  IconButton,
  Input,
  RadioList,
  SearchableSelect,
} from "@the-office/ui";
import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { projectQueries } from "../../api/projects.ts";
import { addDropReason, dropReasonQueries, useEveryTask } from "../../api/work.ts";
import { dayOf } from "../time.ts";
import "./drop-reason-field.css";

/** What the Reason field has picked: none, a saved reason, words for this Task alone, or a Duplicate. */
export type DropReasonKind = "" | "saved" | "custom" | "duplicate";

/** The reason as the field holds it while the user picks: None is `kind: ""`. */
export interface DropReasonDraft {
  readonly kind: DropReasonKind;
  /** The saved reason picked, for Reason; "" until one is. */
  readonly savedId: string;
  /** Its words, kept as picked so Drop sends them without reading the list again. */
  readonly savedWords: string;
  /** Whether New reason is open under Reason. */
  readonly adding: boolean;
  /** The Task it duplicates, for Duplicate; "" until one is picked. */
  readonly taskId: string;
  /** Custom reason's words. */
  readonly text: string;
}

export const NO_DROP_REASON: DropReasonDraft = {
  kind: "",
  savedId: "",
  savedWords: "",
  adding: false,
  taskId: "",
  text: "",
};

const KIND_WORDS: Readonly<Record<DropReasonKind, string>> = {
  "": "None",
  saved: "Reason",
  custom: "Custom reason",
  duplicate: "Duplicate of a Task",
};
const KINDS = ["", "saved", "custom", "duplicate"] as const;

/**
 * What Drop sends for the reason as picked: none when None is picked, or why it can't be sent yet,
 * as Drop's hover says it. A saved or custom reason goes as its words, the service marking a saved
 * one used when the words match one ignoring case.
 */
export function dropReasonOf(
  draft: DropReasonDraft,
): { readonly reason?: DropReason } | { readonly missing: string } {
  switch (draft.kind) {
    case "":
      return {};
    case "saved":
      if (draft.adding) return { missing: "Add or cancel the new reason first" };
      return draft.savedId === ""
        ? { missing: "Pick a saved reason first" }
        : { reason: { kind: "other", text: draft.savedWords } };
    case "custom":
      return draft.text.trim() === ""
        ? { missing: "Write the reason first" }
        : { reason: { kind: "other", text: draft.text.trim() } };
    case "duplicate":
      return draft.taskId === ""
        ? { missing: "Pick the Task it duplicates" }
        : { reason: { kind: "duplicate", taskId: draft.taskId } };
  }
}

/**
 * How a Dropped Task's reason reads: its words as written, a Duplicate's with its Task's title; a
 * Task dropped before saved reasons keeps "Won't fix" or "Can't reproduce".
 */
export function dropReasonWords(reason: DropReason, duplicated: TaskSummary | undefined): string {
  switch (reason.kind) {
    case "wont-fix":
      return "Won't fix";
    case "cant-reproduce":
      return "Can't reproduce";
    case "other":
      return reason.text;
    case "duplicate":
      return `Duplicate of ${duplicated?.title ?? "a Task no longer readable"}`;
  }
}

function same(first: string, second: string): boolean {
  return first.trim().toLowerCase() === second.trim().toLowerCase();
}

function usedLine(reason: SavedDropReason): string {
  return reason.lastUsedAt === null ? "Not used yet" : `Last used ${dayOf(reason.lastUsedAt)}`;
}

/**
 * Drop's optional reason, shared by the Drop window and the Gate's Drop step: None picked at
 * first; Reason picks a saved reason or adds one with +; Custom reason is words for this Task alone;
 * Duplicate asks which Task, any but this one in any Project, Done, Dropped and archived ones too.
 */
export function DropReasonField({
  task,
  draft,
  onChange,
}: {
  readonly task: TaskSummary;
  readonly draft: DropReasonDraft;
  readonly onChange: (draft: DropReasonDraft) => void;
}): ReactNode {
  const name = useId();
  const tasks = useEveryTask().data ?? [];
  const others = tasks.filter(({ id }) => id !== task.id);
  const saved = useQuery(dropReasonQueries.list());
  const reasons = saved.data;
  // The pick follows a rename in Settings and lets go of a reason removed there.
  useEffect(() => {
    if (!reasons || saved.isFetching || draft.savedId === "") return;
    const picked = reasons.find(({ id }) => id === draft.savedId);
    if (!picked) onChange({ ...draft, savedId: "", savedWords: "" });
    else if (picked.words !== draft.savedWords) onChange({ ...draft, savedWords: picked.words });
  }, [reasons, saved.isFetching, draft, onChange]);
  const pick = (value: string): void => {
    const kind = KINDS.find((each) => each === value) ?? "";
    // With nothing saved yet, Reason has nothing to pick: it opens New reason at once.
    onChange({ ...draft, kind, adding: kind === "saved" && reasons?.length === 0 });
  };
  const details: Partial<Record<DropReasonKind, ReactNode>> = {
    saved: <SavedReasonDetail draft={draft} onChange={onChange} reasons={reasons ?? []} />,
    custom: (
      <Input
        aria-label="Custom reason"
        placeholder="Why it is dropped"
        hint="For this Task alone: it isn't saved."
        maxLength={DROP_REASON_WORDS_MAX}
        required
        value={draft.text}
        onChange={(event) => onChange({ ...draft, text: event.target.value })}
      />
    ),
    duplicate: (
      <>
        <SearchableSelect
          label="The Task it duplicates"
          labelHidden
          placeholder="Find a Task by its title"
          value={draft.taskId}
          options={others.map(({ id, title }) => ({ value: id, label: title }))}
          onChange={(taskId) => onChange({ ...draft, taskId })}
          clearLabel="Clear the Task it duplicates"
          noMatches="No Task matches"
        />
        <p className="dialog-hint">The Task this one duplicates. Required for Duplicate.</p>
      </>
    ),
  };
  return (
    <Field label="Reason" hint="Optional.">
      <RadioList
        label="Reason"
        name={name}
        options={KINDS.map((kind) => ({
          value: kind,
          label: KIND_WORDS[kind],
          aside:
            kind === "saved" && reasons ? (
              <span className="drop-reason-aside">
                {reasons.length === 0 ? "None saved yet" : `${reasons.length} saved`}
              </span>
            ) : undefined,
          detail: details[kind],
        }))}
        value={draft.kind}
        onChange={pick}
      />
      <IssueClosedLine task={task} kind={draft.kind} />
    </Field>
  );
}

/** Reason's select of the saved reasons, + beside it and New reason under it. */
function SavedReasonDetail({
  draft,
  onChange,
  reasons,
}: {
  readonly draft: DropReasonDraft;
  readonly onChange: (draft: DropReasonDraft) => void;
  readonly reasons: readonly SavedDropReason[];
}): ReactNode {
  const queryClient = useQueryClient();
  const [words, setWords] = useState("");
  const [problem, setProblem] = useState("");
  const [note, setNote] = useState("");
  const adding = useMutation({
    mutationFn: (newWords: string) => addDropReason(newWords),
    onSuccess: (added) => {
      // Saved at Add, not at Drop; the list holds it before it is read again, so the pick stays.
      queryClient.setQueryData(dropReasonQueries.list().queryKey, (list) => [
        added,
        ...(list ?? []).filter(({ id }) => id !== added.id),
      ]);
      onChange({ ...draft, savedId: added.id, savedWords: added.words, adding: false });
      setNote(`“${added.words}” saved and picked.`);
      setWords("");
    },
    onError: (error) => setProblem(error.message),
  });
  const open = (): void => {
    setWords("");
    setProblem("");
    setNote("");
    onChange({ ...draft, adding: true });
  };
  const close = (): void => {
    setWords("");
    setProblem("");
    onChange({ ...draft, adding: false });
  };
  const add = (): void => {
    const trimmed = words.trim();
    if (trimmed === "") return;
    const existing = reasons.find((reason) => same(reason.words, trimmed));
    if (existing) {
      onChange({ ...draft, savedId: existing.id, savedWords: existing.words, adding: false });
      setNote(`“${existing.words}” is saved already, so it's picked.`);
      setWords("");
      setProblem("");
    } else if (reasons.length >= SAVED_DROP_REASONS_MAX) {
      setProblem(
        `The list holds ${SAVED_DROP_REASONS_MAX} reasons: remove one in Settings › Drop reasons first.`,
      );
    } else {
      adding.mutate(trimmed);
    }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Enter") {
      event.preventDefault();
      add();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  };
  return (
    <>
      <div className="drop-reason-pick">
        <SearchableSelect
          label="Saved reason"
          labelHidden
          placeholder="Pick a saved reason"
          value={draft.savedId}
          options={reasons.map((reason) => ({
            value: reason.id,
            label: reason.words,
            line: usedLine(reason),
          }))}
          onChange={(savedId) => {
            const picked = reasons.find(({ id }) => id === savedId);
            setNote("");
            onChange({ ...draft, savedId, savedWords: picked?.words ?? "" });
          }}
          clearLabel="Clear the saved reason"
          noMatches={
            reasons.length === 0 ? "No saved reason yet. Add one with +" : "No saved reason matches"
          }
        />
        <IconButton
          variant="secondary"
          icon={<Icon name="plus" size={14} />}
          label="Add a reason"
          aria-expanded={draft.adding}
          onClick={draft.adding ? close : open}
        />
      </div>
      {draft.adding && (
        <div className="drop-reason-new">
          <Input
            label="New reason"
            placeholder="Write the reason"
            maxLength={DROP_REASON_WORDS_MAX}
            autoComplete="off"
            autoFocus
            error={problem === "" ? undefined : problem}
            value={words}
            onChange={(event) => {
              setWords(event.target.value);
              setProblem("");
            }}
            onKeyDown={onKeyDown}
          />
          <div className="drop-reason-new-actions">
            <Button
              variant="primary"
              size="sm"
              loading={adding.isPending}
              disabled={words.trim() === ""}
              onClick={add}
            >
              Add
            </Button>
            <Button variant="secondary" size="sm" onClick={close}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {note !== "" && !draft.adding && (
        <p className="drop-reason-saved" role="status">
          {note}
        </p>
      )}
      {!draft.adding && note === "" && (
        <p className="dialog-hint">
          {reasons.length === 0
            ? "No saved reason yet. Add one with +."
            : "Settings › Drop reasons keeps them. + adds one."}
        </p>
      )}
    </>
  );
}

/**
 * Says the Task's GitHub issue will be closed, with the reason while a saved or custom one is
 * picked, as a duplicate for Duplicate, while it has one and its Project's "Close with the drop
 * reason" switch is on.
 */
function IssueClosedLine({
  task,
  kind,
}: {
  readonly task: TaskSummary;
  readonly kind: DropReasonKind;
}): ReactNode {
  const issue = useQuery(projectQueries.issueLink(task.id)).data;
  const project = useQuery(projectQueries.list()).data?.find(({ id }) => id === task.projectId);
  if (!issue || !project?.issueSettings.closeOnDrop) return null;
  const how =
    kind === "saved" || kind === "custom"
      ? " with this reason"
      : kind === "duplicate"
        ? " as a duplicate"
        : "";
  return (
    <p className="dialog-hint">
      GitHub issue #{issue.number} will be closed{how}, as {project.name} closes issues of dropped
      Tasks.
    </p>
  );
}
