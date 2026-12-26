import { useQuery } from "@tanstack/react-query";
import {
  betterScoreSchema,
  EXPERIMENT_BOUNDS,
  type BetterScore,
  type Project,
} from "@the-office/contracts";
import {
  Alert,
  Button,
  Icon,
  IconButton,
  Input,
  SegmentedControl,
  Select,
  Textarea,
} from "@the-office/ui";
import { Fragment, type ReactNode } from "react";
import { experimentQueries } from "../../api/experiments.ts";
import { PathsField, SwitchChoice } from "../../shell/window-part.tsx";
import {
  checkFieldKey,
  newCheck,
  type CheckDraft,
  type ExperimentDraft,
  type FieldErrors,
} from "./experiment-draft.ts";
import { BETTER_NAMES, commandName, filesNowWords } from "./experiment-words.ts";

export interface SetupFieldsProps {
  readonly draft: ExperimentDraft;
  readonly change: (fields: Partial<ExperimentDraft>) => void;
  readonly errors: FieldErrors;
  /** Undefined while none is chosen. */
  readonly project: Project | undefined;
}

const BETTER_OPTIONS = betterScoreSchema.options.map((value) => ({
  value,
  label: BETTER_NAMES[value],
}));

const CHECK_KINDS: readonly { readonly value: CheckDraft["kind"]; readonly label: string }[] = [
  { value: "must-pass", label: "Must pass" },
  { value: "must-not-get-worse", label: "Must not get worse" },
];

export function WhatToImproveFields({
  draft,
  change,
  errors,
  projects,
  projectFixed,
  onProject,
}: SetupFieldsProps & {
  readonly projects: readonly Project[];
  /** An Experiment stays in the Project it was set up on. */
  readonly projectFixed: boolean;
  readonly onProject: (project: Project) => void;
}): ReactNode {
  return (
    <>
      <Select
        label="Project"
        placeholder="Choose a Project"
        disabled={projectFixed}
        {...errorOf(errors["projectId"])}
        options={projects.map(({ id, name }) => ({ value: id, label: name }))}
        value={draft.projectId}
        onChange={(chosen) => {
          const project = projects.find(({ id }) => id === chosen);
          if (project) onProject(project);
        }}
      />
      <Input
        label="Title"
        placeholder="Faster unit tests"
        {...errorOf(errors["title"])}
        value={draft.title}
        onChange={(event) => change({ title: event.target.value })}
      />
      <Textarea
        label="Goal"
        rows={3}
        {...errorOf(errors["goal"])}
        value={draft.goal}
        onChange={(event) => change({ goal: event.target.value })}
      />
    </>
  );
}

export function ScoreFields({ draft, change, errors, project }: SetupFieldsProps): ReactNode {
  return (
    <>
      <CommandSelect
        label="Score command"
        hint="One of the Project's commands. It must print a number."
        none="None chosen"
        error={errors["scoreCommand"]}
        project={project}
        command={draft.scoreCommand ?? ""}
        onChange={(command) => change({ scoreCommand: command === "" ? null : command })}
      />
      <PathsField
        label="Runs before it"
        hint="The Project's commands by key, in order. Once per scoring, such as a build."
        error={errors["commandsBefore"]}
        addLabel="Add a command"
        paths={draft.commandsBefore}
        suggestions={project?.commands.map(({ key }) => key) ?? []}
        onChange={(commandsBefore) => change({ commandsBefore })}
      />
      <div className="window-part-row">
        <Input
          label="Score's label"
          hint="The Office reads the number after it, in the last line that has it: score: 12.5."
          {...errorOf(errors["scoreLabel"])}
          value={draft.scoreLabel}
          onChange={(event) => change({ scoreLabel: event.target.value })}
        />
        <BetterField better={draft.better} onChange={(better) => change({ better })} />
      </div>
      <div className="window-part-row">
        <Input
          label="Runs per try"
          inputMode="numeric"
          hint="The median counts. A score that varies takes twice the time."
          {...errorOf(errors["runsPerTry"])}
          value={draft.runsPerTry}
          onChange={(event) => change({ runsPerTry: event.target.value })}
        />
        <Input
          label="At most"
          inputMode="numeric"
          suffix="min each"
          {...errorOf(errors["timeLimitMinutes"])}
          value={draft.timeLimitMinutes}
          onChange={(event) => change({ timeLimitMinutes: event.target.value })}
        />
        <Input
          label="Smallest improvement"
          inputMode="decimal"
          suffix="%"
          hint="A try counts when it is better by at least this."
          {...errorOf(errors["smallestImprovement"])}
          value={draft.smallestImprovement}
          onChange={(event) => change({ smallestImprovement: event.target.value })}
        />
      </div>
      <p className="window-part-note">
        The start is always run at least twice. If the same code gives different scores, such as a
        time, the best is run again beside every try, which takes twice as long.
      </p>
    </>
  );
}

export function ChecksFields({ draft, change, errors, project }: SetupFieldsProps): ReactNode {
  const { checks } = draft;
  const changeCheck = (id: string, fields: Partial<CheckDraft>): void =>
    change({ checks: checks.map((each) => (each.id === id ? { ...each, ...fields } : each)) });
  return (
    <>
      {checks.length === 0 ? (
        <p className="dialog-text">
          None yet. A try that improves the score is kept whatever else it breaks.
        </p>
      ) : (
        <ul className="experiment-checks">
          {checks.map((check, index) => (
            <li key={check.id}>
              <CheckFields
                check={check}
                name={`Check ${index + 1}`}
                errors={errors}
                project={project}
                onChange={(fields) => changeCheck(check.id, fields)}
                onRemove={() => change({ checks: checks.filter(({ id }) => id !== check.id) })}
              />
            </li>
          ))}
        </ul>
      )}
      <FieldError reason={errors["checks"]} />
      <div>
        <Button
          size="sm"
          variant="secondary"
          iconLeft={<Icon name="plus" size={14} />}
          onClick={() => change({ checks: [...checks, newCheck()] })}
        >
          Add a check
        </Button>
      </div>
    </>
  );
}

function CheckFields({
  check,
  name,
  errors,
  project,
  onChange,
  onRemove,
}: {
  readonly check: CheckDraft;
  readonly name: string;
  readonly errors: FieldErrors;
  readonly project: Project | undefined;
  readonly onChange: (fields: Partial<CheckDraft>) => void;
  readonly onRemove: () => void;
}): ReactNode {
  const mustPass = check.kind === "must-pass";
  return (
    <div className="experiment-check" role="group" aria-label={name}>
      <div className="experiment-check-head">
        <SegmentedControl
          size="sm"
          options={[...CHECK_KINDS]}
          value={check.kind}
          onChange={(chosen) => {
            const kind = CHECK_KINDS.find(({ value }) => value === chosen);
            if (kind) onChange({ kind: kind.value });
          }}
        />
        <IconButton
          size="sm"
          icon={<Icon name="trash-2" size={14} />}
          label={`Remove ${name.toLowerCase()}`}
          onClick={onRemove}
        />
      </div>
      <CommandSelect
        label={mustPass ? "Command" : "Read from"}
        none={mustPass ? "Choose a command" : "The score's output"}
        error={errors[checkFieldKey(check.id, "command")]}
        project={project}
        command={check.command}
        onChange={(command) => onChange({ command })}
      />
      {!mustPass && (
        <>
          <div className="window-part-row">
            <Input
              label="Its label"
              value={check.label}
              onChange={(event) => onChange({ label: event.target.value })}
            />
            <Input
              label="May get worse by"
              inputMode="decimal"
              suffix="%"
              {...errorOf(errors[checkFieldKey(check.id, "mayGetWorseBy")])}
              value={check.mayGetWorseBy}
              onChange={(event) => onChange({ mayGetWorseBy: event.target.value })}
            />
          </div>
          <BetterField better={check.better} onChange={(better) => onChange({ better })} />
        </>
      )}
    </div>
  );
}

export function WhatMayChangeFields({
  draft,
  change,
  errors,
  project,
}: SetupFieldsProps): ReactNode {
  return (
    <>
      <PathsField
        label="Files that may change"
        hint="Paths or patterns from the repository's root, such as src/pricing/**."
        error={errors["filesThatMayChange"]}
        addLabel="Add a path that may change"
        paths={draft.filesThatMayChange}
        onChange={(filesThatMayChange) => change({ filesThatMayChange })}
      />
      {project && draft.filesThatMayChange.length > 0 && (
        <MatchingFiles projectId={project.id} patterns={draft.filesThatMayChange} />
      )}
      <PathsField
        label="Never these"
        hint="Lock the code and data that do the measuring, and the tests. The install inputs, the Agents' own settings and every file a command line names are locked already; a folder it names is open only to a path that starts inside it."
        error={errors["lockedFiles"]}
        addLabel="Add a path that never changes"
        paths={draft.lockedFiles}
        onChange={(lockedFiles) => change({ lockedFiles })}
      />
      <Alert tone="info" title="What The Office can't tell">
        The score command runs the code that may change, so a change could please the score without
        being better, such as skipping the work it times. Lock what does the measuring and the test
        files the commands run, as a path that reaches them leaves them open. Add checks, and read
        the winner&apos;s change.
      </Alert>
    </>
  );
}

/** How many files of the base branch each pattern names now, so a mistyped one shows. */
function MatchingFiles({
  projectId,
  patterns,
}: {
  readonly projectId: string;
  readonly patterns: readonly string[];
}): ReactNode {
  const { data, error } = useQuery(experimentQueries.matchingFiles(projectId, patterns));
  if (error) return <FieldError reason={error.message} />;
  return (
    <ul className="experiment-lines window-part-note" aria-label="Files they match">
      {data?.counts.map(({ pattern, files }) => (
        <li key={pattern}>
          <code>{pattern}</code>: {filesNowWords(files)}
        </li>
      ))}
    </ul>
  );
}

export function BudgetFields({ draft, change, errors }: SetupFieldsProps): ReactNode {
  const { min, max } = EXPERIMENT_BOUNDS.tries;
  return (
    <>
      <div className="window-part-row">
        <Input
          label="Tries"
          inputMode="numeric"
          placeholder="No limit"
          hint={`${min} to ${max}.`}
          {...errorOf(errors["tries"])}
          value={draft.tries}
          onChange={(event) => change({ tries: event.target.value })}
        />
        <Input
          label="Tokens"
          inputMode="numeric"
          placeholder="No limit"
          hint="Only the Agent uses any: scoring costs none."
          {...errorOf(errors["tokens"])}
          value={draft.tokens}
          onChange={(event) => change({ tokens: event.target.value })}
        />
      </div>
      <p className="window-part-note">
        The first one spent ends it. The last try may pass a budget in tokens a little.
      </p>
      <SwitchChoice
        name="Also end when nothing is better"
        line="After this many tries in a row with nothing better."
        on={draft.endsAfterNothingBetter}
        onChange={(endsAfterNothingBetter) => change({ endsAfterNothingBetter })}
      />
      {draft.endsAfterNothingBetter && (
        <Input
          label="Tries in a row"
          inputMode="numeric"
          {...errorOf(errors["endAfterNothingBetter"])}
          value={draft.endAfterNothingBetter}
          onChange={(event) => change({ endAfterNothingBetter: event.target.value })}
        />
      )}
    </>
  );
}

/** One of the Project's commands, its command line under it; blank for none. */
function CommandSelect({
  label,
  hint,
  none,
  error,
  project,
  command,
  onChange,
}: {
  readonly label: string;
  readonly hint?: string;
  /** What choosing none is called. */
  readonly none: string;
  readonly error: string | undefined;
  readonly project: Project | undefined;
  readonly command: string;
  readonly onChange: (command: string) => void;
}): ReactNode {
  const commands = project?.commands ?? [];
  const chosen = commands.find(({ key }) => key === command);
  // One the Project no longer has stays listed, so the refusal names what is chosen.
  const gone = command !== "" && !chosen;
  return (
    <Fragment>
      <Select
        label={label}
        {...(hint !== undefined && { hint })}
        {...errorOf(error)}
        options={[
          { value: "", label: project ? none : "Choose a Project first" },
          ...commands.map(({ key, name }) => ({ value: key, label: name })),
          ...(gone ? [{ value: command, label: commandName(project, command) }] : []),
        ]}
        value={command}
        onChange={onChange}
      />
      {chosen && <code className="experiment-command-line">{chosen.commandLine}</code>}
    </Fragment>
  );
}

export function BetterField({
  better,
  onChange,
}: {
  readonly better: BetterScore;
  readonly onChange: (better: BetterScore) => void;
}): ReactNode {
  return (
    <div className="experiment-better" role="group" aria-label="Better is">
      <span className="experiment-better-label">Better is</span>
      <SegmentedControl
        options={[...BETTER_OPTIONS]}
        value={better}
        onChange={(chosen) => onChange(betterScoreSchema.parse(chosen))}
      />
    </div>
  );
}

export function FieldError({ reason }: { readonly reason: string | undefined }): ReactNode {
  return reason !== undefined && <p className="experiment-field-error">{reason}</p>;
}

/** A field's error as a prop, left out while there is none. */
export function errorOf(reason: string | undefined): { readonly error?: string } {
  return reason === undefined ? {} : { error: reason };
}
