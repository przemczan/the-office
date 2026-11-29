import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DROP_REASON_WORDS_MAX,
  SAVED_DROP_REASONS_MAX,
  type SavedDropReason,
} from "@the-office/contracts";
import { Button, Card, Icon, IconButton, Input } from "@the-office/ui";
import { useState, type KeyboardEvent, type ReactNode } from "react";
import {
  addDropReason,
  dropReasonQueries,
  removeDropReason,
  renameDropReason,
} from "../../../api/work.ts";
import { usePageHeading } from "../../../shell/page-heading.tsx";
import { dayOf } from "../../../shell/time.ts";
import { useToast } from "../../../shell/toasts.tsx";
import { SettingsCardTitle, SettingsProblem } from "../settings-card-parts.tsx";
import "./drop-reasons.css";

/** What is being edited: a new reason at the top of the list, or one reason by its id. */
type Editing = { readonly id: string | "new"; readonly words: string; readonly problem: string };

function same(first: string, second: string): boolean {
  return first.trim().toLowerCase() === second.trim().toLowerCase();
}

/** Settings › Drop reasons: the Office-wide list the Drop window offers under Reason. */
export function DropReasonsSection(): ReactNode {
  usePageHeading({ title: "Settings", crumb: "Drop reasons" });
  const list = useQuery(dropReasonQueries.list());
  const queryClient = useQueryClient();
  const showToast = useToast();
  const [editing, setEditing] = useState<Editing>();
  const refresh = (): Promise<void> => queryClient.invalidateQueries(dropReasonQueries.list());
  const saving = useMutation({
    mutationFn: ({ id, words }: { id: string; words: string }) =>
      id === "new" ? addDropReason(words) : renameDropReason(id, words),
    onSuccess: async (saved, { id }) => {
      setEditing(undefined);
      await refresh();
      showToast(id === "new" ? `“${saved.words}” added.` : `Renamed to “${saved.words}”.`);
    },
    onError: (error) => setEditing((now) => now && { ...now, problem: error.message }),
  });
  const removing = useMutation({
    mutationFn: ({ id }: { id: string; words: string }) => removeDropReason(id),
    onSuccess: async (_, { words }) => {
      setEditing(undefined);
      await refresh();
      showToast(`“${words}” removed. Tasks dropped with it keep it.`);
    },
  });
  const reasons = list.data ?? [];
  const save = (): void => {
    if (!editing) return;
    const words = editing.words.trim();
    if (words === "") {
      setEditing({ ...editing, problem: "Write the reason first." });
      return;
    }
    const taken = reasons.find((reason) => same(reason.words, words) && reason.id !== editing.id);
    if (taken) {
      setEditing({ ...editing, problem: `“${taken.words}” is saved already.` });
      return;
    }
    if (editing.id === "new" && reasons.length >= SAVED_DROP_REASONS_MAX) {
      setEditing({
        ...editing,
        problem: `The list holds ${SAVED_DROP_REASONS_MAX} reasons: remove one first.`,
      });
      return;
    }
    saving.mutate({ id: editing.id, words });
  };
  const cancel = (): void => setEditing(undefined);
  return (
    <>
      <Card
        title={<SettingsCardTitle icon="tag">Drop reasons</SettingsCardTitle>}
        subtitle="The reasons the Drop window offers under Reason, the last used first. A reason added there with + is saved here too. Renaming or removing one changes only what is offered: Tasks already dropped keep the words they were dropped with."
        actions={
          <Button
            variant="secondary"
            size="sm"
            iconLeft={<Icon name="plus" size={14} />}
            disabled={editing?.id === "new"}
            onClick={() => setEditing({ id: "new", words: "", problem: "" })}
          >
            Add a reason
          </Button>
        }
      >
        {list.data &&
          (reasons.length === 0 && editing?.id !== "new" ? (
            <p className="drop-reasons-empty">
              No saved reason yet. Add one here, or with + when you drop a Task.
            </p>
          ) : (
            <ul className="drop-reasons-list" aria-label="Drop reasons">
              {editing?.id === "new" && (
                <li className="drop-reasons-row">
                  <EditRow
                    label="New reason"
                    editing={editing}
                    saving={saving.isPending}
                    onChange={setEditing}
                    onSave={save}
                    onCancel={cancel}
                  />
                </li>
              )}
              {reasons.map((reason) => (
                <li key={reason.id} className="drop-reasons-row">
                  {editing?.id === reason.id ? (
                    <EditRow
                      label="Reason"
                      editing={editing}
                      saving={saving.isPending}
                      onChange={setEditing}
                      onSave={save}
                      onCancel={cancel}
                    />
                  ) : (
                    <ReasonRow
                      reason={reason}
                      onRename={() =>
                        setEditing({ id: reason.id, words: reason.words, problem: "" })
                      }
                      onRemove={() => removing.mutate({ id: reason.id, words: reason.words })}
                    />
                  )}
                </li>
              ))}
            </ul>
          ))}
        <SettingsProblem title="The Drop reasons can't be read" error={list.error} />
        <SettingsProblem title="The Drop reason wasn't removed" error={removing.error} />
      </Card>
      <p className="settings-note">
        {list.data
          ? `${reasons.length} of ${SAVED_DROP_REASONS_MAX} reasons saved`
          : `Up to ${SAVED_DROP_REASONS_MAX} reasons`}
        , each 1 to {DROP_REASON_WORDS_MAX} characters. A custom reason is for one Task alone and
        isn&apos;t listed here.
      </p>
    </>
  );
}

function ReasonRow({
  reason,
  onRename,
  onRemove,
}: {
  readonly reason: SavedDropReason;
  readonly onRename: () => void;
  readonly onRemove: () => void;
}): ReactNode {
  return (
    <>
      <span className="drop-reasons-words">
        <span className="drop-reasons-text" title={reason.words}>
          {reason.words}
        </span>
        <span className="drop-reasons-when">
          {reason.lastUsedAt === null ? "Not used yet" : `Last used ${dayOf(reason.lastUsedAt)}`}
        </span>
      </span>
      <span className="drop-reasons-actions">
        <IconButton
          size="sm"
          icon={<Icon name="pencil" size={14} />}
          label={`Rename “${reason.words}”`}
          onClick={onRename}
        />
        <IconButton
          size="sm"
          icon={<Icon name="trash-2" size={14} />}
          label={`Remove “${reason.words}”`}
          onClick={onRemove}
        />
      </span>
    </>
  );
}

function EditRow({
  label,
  editing,
  saving,
  onChange,
  onSave,
  onCancel,
}: {
  readonly label: string;
  readonly editing: Editing;
  readonly saving: boolean;
  readonly onChange: (editing: Editing) => void;
  readonly onSave: () => void;
  readonly onCancel: () => void;
}): ReactNode {
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Enter") {
      event.preventDefault();
      onSave();
    } else if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
    }
  };
  return (
    <span className="drop-reasons-edit">
      <Input
        aria-label={label}
        placeholder={editing.id === "new" ? "Write the reason" : undefined}
        maxLength={DROP_REASON_WORDS_MAX}
        autoComplete="off"
        autoFocus
        error={editing.problem === "" ? undefined : editing.problem}
        value={editing.words}
        onChange={(event) => onChange({ ...editing, words: event.target.value, problem: "" })}
        onKeyDown={onKeyDown}
      />
      <IconButton
        size="sm"
        icon={<Icon name="check" size={14} />}
        label="Save"
        disabled={saving}
        onClick={onSave}
      />
      <IconButton size="sm" icon={<Icon name="x" size={14} />} label="Cancel" onClick={onCancel} />
    </span>
  );
}
