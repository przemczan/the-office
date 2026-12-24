import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import type {
  InstalledApp,
  InstalledAppCommandChange,
  InstalledAppOperation,
  RunAs,
  StatusReading,
} from "@the-office/contracts";
import { Alert, Button, Icon, Input, SegmentedControl, Select, Textarea } from "@the-office/ui";
import { useEffect, useId, useState, type ReactNode } from "react";
import {
  changeInstalledAppCommand,
  installedAppQueries,
  useTakeAnsweredInstalledApp,
} from "../../../api/installed-apps.ts";
import { HEALTH_WORDS } from "../../../shell/installed-apps/installed-app-words.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { useToast } from "../../../shell/toasts.tsx";
import {
  commandChangeOf,
  commandDraftOf,
  savedCommandOf,
  statusFieldsOf,
  textsOf,
  TIME_UNITS,
  type CommandDraft,
  type TextsDraft,
} from "./command-draft.ts";
import { operationLabel, RUN_AS_WORDS, runTheSetupWords } from "./installed-app-words.ts";
import { SavedMeanwhileNote } from "./saved-meanwhile-note.tsx";

const RUN_AS_OPTIONS = (["account", "root"] as const satisfies readonly RunAs[]).map((value) => ({
  value,
  label: RUN_AS_WORDS[value],
}));

/** An operation's command, edited in its row's place. */
export function CommandEditor({
  app,
  operation,
  onDone,
}: {
  readonly app: InstalledApp;
  readonly operation: InstalledAppOperation;
  readonly onDone: () => void;
}): ReactNode {
  const [first] = useState(() => commandDraftOf(app, operation));
  const [draft, setDraft] = useState(first);
  const [savedAtFirst] = useState(() => savedCommandOf(app, operation));
  const label = operationLabel(operation);
  const takeAnswered = useTakeAnsweredInstalledApp();
  const showToast = useToast();
  const saving = useMutation({
    mutationFn: (change: InstalledAppCommandChange) =>
      changeInstalledAppCommand(app.id, operation, change),
    // As the save is sent: the event it causes can show the app saved before it is answered.
    onMutate: () => ({ before: app.commands[operation] }),
    onSuccess: async (saved, { command }, { before }) => {
      const held = before?.line !== command?.line || before?.runAs !== command?.runAs;
      onDone();
      showToast(
        `${label} ${command === null ? "cleared" : "saved"}.${held ? runTheSetupWords(saved.setup) : ""}`,
      );
      await takeAnswered(saved);
    },
  });
  const checked = commandChangeOf(draft, operation);
  const problem = "problem" in checked ? checked.problem : undefined;
  const changed = JSON.stringify(draft) !== JSON.stringify(first);
  const change = (next: Partial<CommandDraft>): void => setDraft({ ...draft, ...next });
  return (
    <div className="installed-app-command-editor">
      <Textarea
        label="Command"
        rows={2}
        hint="One line of bash. It runs exactly as written, without a terminal, so it can't answer a question. Put no secret in it."
        spellCheck={false}
        value={draft.line}
        onChange={({ target }) => change({ line: target.value })}
      />
      <div className="installed-app-fields">
        <div className="installed-app-field" role="group" aria-label="Run as">
          <span className="installed-app-label">Run as</span>
          <div className="installed-app-run-as">
            <SegmentedControl
              options={RUN_AS_OPTIONS}
              value={draft.runAs}
              onChange={(value) => change({ runAs: value === "root" ? "root" : "account" })}
            />
          </div>
          <small>root gets this whole line, and nothing else.</small>
        </div>
        <div className="installed-app-field">
          <div className="installed-app-time">
            <Input
              label="Time limit"
              inputMode="numeric"
              value={draft.timeAmount}
              onChange={({ target }) => change({ timeAmount: target.value })}
            />
            <Select
              label="Unit"
              options={TIME_UNITS.map(({ value, label: words }) => ({ value, label: words }))}
              value={draft.timeUnit}
              onChange={(value) =>
                change({ timeUnit: value === "minutes" ? "minutes" : "seconds" })
              }
            />
          </div>
          <small>10 seconds to 4 hours.</small>
        </div>
      </div>
      {operation === "status" && (
        <>
          <Input
            label="Version follows"
            hint="The version is the first thing like one after this text, on the same line."
            value={draft.versionFollows}
            onChange={({ target }) => change({ versionFollows: target.value })}
          />
          <div className="installed-app-fields">
            <TextsField
              label="Healthy when it shows"
              hint="All of them must show."
              draft={draft.healthy}
              change={(healthy) => change({ healthy })}
            />
            <TextsField
              label="Unhealthy when it shows"
              hint="Any one is enough. A command that fails is Unhealthy too."
              draft={draft.unhealthy}
              change={(unhealthy) => change({ unhealthy })}
            />
          </div>
          <Trial app={app} draft={draft} />
        </>
      )}
      {savedCommandOf(app, operation) !== savedAtFirst && <SavedMeanwhileNote what={label} />}
      {saving.error && <RefusalAlert title={`${label} wasn't saved`} error={saving.error} />}
      <div className="installed-app-buttons">
        <Button
          loading={saving.isPending}
          disabled={!changed || problem !== undefined}
          title={changed ? problem : "No changes to save"}
          onClick={() => {
            if ("change" in checked) saving.mutate(checked.change);
          }}
        >
          Save
        </Button>
        <Button variant="ghost" disabled={saving.isPending} onClick={onDone}>
          Discard
        </Button>
        {app.commands[operation] !== null && (
          <Button
            variant="danger-ghost"
            disabled={saving.isPending}
            onClick={() => saving.mutate({ command: null })}
          >
            Clear the command
          </Button>
        )}
        {changed && problem !== undefined && (
          <span className="installed-app-problem" role="status">
            {problem}
          </span>
        )}
      </div>
    </div>
  );
}

/** A list of texts: each with a cross, and a field whose Enter or Add lists what it holds. */
function TextsField({
  label,
  hint,
  draft,
  change,
}: {
  readonly label: string;
  readonly hint: string;
  readonly draft: TextsDraft;
  readonly change: (draft: TextsDraft) => void;
}): ReactNode {
  const id = useId();
  const add = (): void => change({ texts: textsOf(draft), typed: "" });
  return (
    <div className="installed-app-field">
      <Input
        id={id}
        label={label}
        hint={hint}
        value={draft.typed}
        onChange={({ target }) => change({ ...draft, typed: target.value })}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          add();
        }}
        suffix={
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Add to ${label}`}
            disabled={draft.typed.trim() === ""}
            onClick={add}
          >
            Add
          </Button>
        }
      />
      {draft.texts.length > 0 && (
        <ul className="installed-app-chips" aria-label={label}>
          {draft.texts.map((text) => (
            <Chip
              key={text}
              removeLabel={`Remove ${text}`}
              onRemove={() =>
                change({ ...draft, texts: draft.texts.filter((listed) => listed !== text) })
              }
            >
              <code>{text}</code>
            </Chip>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Chip({
  removeLabel,
  onRemove,
  disabled = false,
  children,
}: {
  readonly removeLabel: string;
  readonly onRemove: () => void;
  readonly disabled?: boolean;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <li className="installed-app-chip">
      {children}
      <button type="button" aria-label={removeLabel} disabled={disabled} onClick={onRemove}>
        <Icon name="x" size={12} />
      </button>
    </li>
  );
}

/** Long enough that typing a word asks once. */
const TRIAL_DELAY_MS = 300;

/** What the Status fields being typed, as they last could be saved, read from the last status. */
function Trial({
  app,
  draft,
}: {
  readonly app: InstalledApp;
  readonly draft: CommandDraft;
}): ReactNode {
  const [tried, setTried] = useState(() => statusFieldsOf(draft) ?? app.statusFields);
  useEffect(() => {
    const fields = statusFieldsOf(draft);
    if (fields === undefined) return undefined;
    const timer = setTimeout(() => setTried(fields), TRIAL_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft]);
  const trial = useQuery({
    ...installedAppQueries.statusFieldTrial(app.id, tried),
    enabled: app.status !== null,
    placeholderData: keepPreviousData,
  });
  if (trial.error) {
    return <RefusalAlert title="These can't be tried on the last status" error={trial.error} />;
  }
  const reading = trial.data?.reading;
  if (app.status === null || reading === null) {
    return (
      <Alert tone="neutral" title="Nothing to try these on yet">
        Once a status is read, what they read from it shows here as you type.
      </Alert>
    );
  }
  if (reading === undefined) return null;
  return (
    <div role="status" aria-label="Read from the last status">
      <Alert
        tone={reading.health === "unhealthy" ? "danger" : "info"}
        title="Read from the last status"
      >
        {trialWords(reading)}
      </Alert>
    </div>
  );
}

function trialWords({ version, health, healthReason }: StatusReading): string {
  const versionWords = version === null ? "No version found" : `Version ${version}`;
  return `${versionWords}, ${HEALTH_WORDS[health].label.toLowerCase()}. ${healthReason}`;
}
