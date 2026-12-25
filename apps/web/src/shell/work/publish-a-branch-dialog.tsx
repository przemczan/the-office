import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type {
  Project,
  PublishBranchAction,
  PublishBranchChoices,
  PublishBranchCommits,
} from "@the-office/contracts";
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  Field,
  Icon,
  RadioGroup,
  SearchableSelect,
  Skeleton,
  Textarea,
} from "@the-office/ui";
import { useEffect, useId, useState, type ReactNode } from "react";
import { projectQueries } from "../../api/projects.ts";
import {
  publishBranch,
  publishBranchQueries,
  readPublishBranchChoicesAgain,
} from "../../api/publish-a-branch.ts";
import { taskQueries } from "../../api/work.ts";
import { NO_BRANCH_MATCHES } from "../branch-picker/branch-picker-words.ts";
import { BranchPicker, type BranchChoice } from "../branch-picker/branch-picker.tsx";
import { ProjectMark } from "../project-mark.tsx";
import { RefusalAlert } from "../refusal-alert.tsx";
import { useNotices } from "../toasts.tsx";
import {
  BRANCHES_UNREAD,
  CHOOSE_A_BRANCH,
  CHOOSE_PROJECT,
  COMMIT_MESSAGE_LABEL,
  COMMITS_LABEL,
  COMMITS_OPTIONS,
  commitsHint,
  NO_PROJECT_MATCHES,
  NO_PROJECT_TO_PUBLISH_IN,
  notStartedNotice,
  OPEN_THE_TASK,
  PIPELINE_SETTING_LINK,
  pipelineProblemTitle,
  PROJECT_LABEL,
  PUBLISH_A_BRANCH,
  PUBLISH_A_BRANCH_TEXT,
  PUBLISH_ALWAYS_RUNS,
  PUBLISH_REFUSED,
  publishingNotice,
  queuedNotice,
  RETRY,
  SOURCE_LABEL,
  STAGES_LABEL,
  SWAP,
  TARGET_LABEL,
  UNTICKED_STAGES_NOTE,
  USED_WHEN_MERGED,
  WHAT_TO_DO_LABEL,
  WHAT_TO_DO_OPTIONS,
  whatToDoHint,
  whyPublishDisabled,
  WRITE_A_COMMIT_MESSAGE,
} from "./publish-a-branch-words.ts";
import "./publish-a-branch.css";

/** What the user chose; a field left undefined takes the window's default for it. */
interface Chosen {
  readonly projectId: string | undefined;
  readonly source: BranchChoice | undefined;
  readonly target: BranchChoice | undefined;
  readonly action: PublishBranchAction | undefined;
  readonly commits: PublishBranchCommits;
  readonly commitMessage: string | undefined;
  /** Ticks changed here, by Stage key. */
  readonly ticks: Readonly<Record<string, boolean>>;
}

const NOTHING_CHOSEN: Chosen = {
  projectId: undefined,
  source: undefined,
  target: undefined,
  action: undefined,
  commits: "squash",
  commitMessage: undefined,
  ticks: {},
};

/**
 * The Publish a branch window (screens/publish-a-branch.md): a Project's source branch is merged
 * into its target branch, or goes to a pull request, by a Publish a branch Task made and started
 * on pressing it. The service says which branches it would refuse as the pair is picked.
 */
export function PublishABranchDialog({
  presetProjectId,
  lockedProject = false,
  onClose,
}: {
  /** The Project chosen when it opens. */
  readonly presetProjectId?: string;
  /** The Project can't be changed. */
  readonly lockedProject?: boolean;
  readonly onClose: () => void;
}): ReactNode {
  const formId = useId();
  const projects = useQuery(projectQueries.list());
  const [chosen, setChosen] = useState<Chosen>({ ...NOTHING_CHOSEN, projectId: presetProjectId });
  const project = projects.data?.find(({ id }) => id === chosen.projectId);
  const projectId = project?.id ?? "";
  useRemoteFetchedOnOpening(projectId);

  const sourceName = chosen.source?.branch ?? "";
  const targetName = chosen.target?.branch ?? project?.baseBranch ?? "";
  // Whether a pull request can be opened doesn't depend on the pair or the action: it settles the
  // default, read once for the Project.
  const firstReading = useQuery({
    ...publishBranchQueries.choices(projectId, undefined, undefined, "merge"),
    enabled: projectId !== "",
  });
  const action: PublishBranchAction =
    chosen.action ??
    (firstReading.data && "ok" in firstReading.data.canOpenPullRequest
      ? "open-pull-request"
      : "merge");
  const reading = useQuery({
    ...publishBranchQueries.choices(
      projectId,
      sourceName === "" ? undefined : sourceName,
      targetName === "" ? undefined : targetName,
      action,
    ),
    enabled: projectId !== "",
    placeholderData: keepPreviousData,
  });
  const choices = reading.data;
  // The previous pair's figures stay shown while the new pair's are read, but never decide them.
  const choicesOfThePair = reading.isPlaceholderData ? undefined : choices;
  const commitMessage = chosen.commitMessage ?? choicesOfThePair?.suggestedCommitMessage ?? "";
  const whyDisabled = whyPublishDisabled(
    {
      projectId,
      source: sourceName,
      commits: chosen.commits,
      commitMessage,
    },
    choicesOfThePair,
  );
  const pipeline =
    choices !== undefined && !("problem" in choices.pipeline) ? choices.pipeline : undefined;
  const stagesToRun =
    pipeline?.stages
      .filter((stage) => stage.alwaysRuns || (chosen.ticks[stage.key] ?? stage.ticked))
      .map(({ key }) => key) ?? [];

  const publishing = usePublishing(onClose);
  const change = (patch: Partial<Chosen>): void => setChosen((before) => ({ ...before, ...patch }));
  const submit = (): void => {
    if (whyDisabled !== undefined || project === undefined) return;
    publishing.mutate({
      projectId: project.id,
      sourceBranch: sourceName,
      targetBranch: targetName,
      action,
      commits: chosen.commits,
      ...(chosen.commits === "squash" && { commitMessage }),
      stagesToRun,
    });
  };
  const swap = (): void =>
    setChosen((before) =>
      before.source === undefined
        ? before
        : {
            ...before,
            source: before.target ?? { kind: "branch", branch: project?.baseBranch ?? "" },
            target: before.source,
          },
    );

  return (
    <Dialog
      size="large"
      title={PUBLISH_A_BRANCH}
      unsavedChanges={
        JSON.stringify(chosen) !== JSON.stringify({ ...NOTHING_CHOSEN, projectId: presetProjectId })
      }
      onClose={onClose}
      actions={
        <Button
          type="submit"
          form={formId}
          loading={publishing.isPending}
          disabled={whyDisabled !== undefined}
          title={whyDisabled}
        >
          {PUBLISH_A_BRANCH}
        </Button>
      }
    >
      <form
        id={formId}
        className="publish-a-branch"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <p className="dialog-text">{PUBLISH_A_BRANCH_TEXT}</p>
        {publishing.error && <RefusalAlert title={PUBLISH_REFUSED} error={publishing.error} />}
        <ProjectField
          projects={projects.data ?? []}
          projectId={projectId}
          locked={lockedProject}
          onChange={(id) => setChosen({ ...NOTHING_CHOSEN, projectId: id })}
        />
        {reading.error && (
          <RefusalAlert
            title={BRANCHES_UNREAD}
            error={reading.error}
            action={
              <Button variant="ghost" size="sm" onClick={() => void reading.refetch()}>
                {RETRY}
              </Button>
            }
          />
        )}
        {project === undefined ? (
          <BranchFieldsOfNoProject />
        ) : (
          <BranchFields
            project={project}
            choices={choices}
            loading={reading.isPending && !reading.error}
            source={chosen.source}
            target={chosen.target}
            onSource={(source) => change({ source })}
            onTarget={(target) => change({ target })}
            onSwap={swap}
          />
        )}
        <Field label={WHAT_TO_DO_LABEL}>
          <RadioGroup
            options={(["open-pull-request", "merge"] as const).map((value) => ({
              value,
              label: WHAT_TO_DO_OPTIONS[value].label,
              description:
                value === "open-pull-request" &&
                choices !== undefined &&
                "reason" in choices.canOpenPullRequest
                  ? choices.canOpenPullRequest.reason
                  : whatToDoHint(value, sourceName, targetName),
              disabled:
                projectId === "" ||
                (value === "open-pull-request" &&
                  (choices === undefined || "reason" in choices.canOpenPullRequest)),
            }))}
            value={action}
            onChange={(value) =>
              change({ action: value === "merge" ? "merge" : "open-pull-request" })
            }
          />
        </Field>
        <Field label={COMMITS_LABEL}>
          <RadioGroup
            options={(["squash", "keep"] as const).map((value) => ({
              value,
              label: COMMITS_OPTIONS[value].label,
              description: commitsHint(value, sourceName, targetName, {
                commitCount: choices?.commitCount ?? null,
                targetMovedSinceFork: choices?.targetMovedSinceFork ?? null,
              }),
              disabled: projectId === "",
            }))}
            value={chosen.commits}
            onChange={(value) => change({ commits: value === "keep" ? "keep" : "squash" })}
          />
          {action === "open-pull-request" && (
            <p className="publish-a-branch-note">{USED_WHEN_MERGED}</p>
          )}
        </Field>
        {chosen.commits === "squash" && (
          <Textarea
            label={COMMIT_MESSAGE_LABEL}
            rows={6}
            value={commitMessage}
            disabled={projectId === ""}
            error={
              choicesOfThePair !== undefined && sourceName !== "" && commitMessage.trim() === ""
                ? WRITE_A_COMMIT_MESSAGE
                : undefined
            }
            onChange={(event) => change({ commitMessage: event.target.value })}
          />
        )}
        <StagesToRun
          project={project}
          choices={choices}
          ticks={chosen.ticks}
          onTick={(key, ticked) => change({ ticks: { ...chosen.ticks, [key]: ticked } })}
        />
      </form>
    </Dialog>
  );
}

function ProjectField({
  projects,
  projectId,
  locked,
  onChange,
}: {
  readonly projects: readonly Project[];
  readonly projectId: string;
  readonly locked: boolean;
  readonly onChange: (projectId: string) => void;
}): ReactNode {
  if (projects.length === 0) return <p className="dialog-text">{NO_PROJECT_TO_PUBLISH_IN}</p>;
  return (
    <SearchableSelect
      label={PROJECT_LABEL}
      placeholder={CHOOSE_PROJECT}
      value={projectId}
      options={projects.map((project) => ({
        value: project.id,
        label: project.name,
        alsoMatches: [project.mark.label],
        mark: <ProjectMark project={project} />,
      }))}
      noMatches={NO_PROJECT_MATCHES}
      disabled={locked}
      onChange={onChange}
    />
  );
}

/** The source and the target, kept disabled until a Project is chosen. */
function BranchFieldsOfNoProject(): ReactNode {
  return (
    <div className="publish-a-branch-branches">
      {[SOURCE_LABEL, TARGET_LABEL].map((label) => (
        <SearchableSelect
          key={label}
          label={label}
          value=""
          options={[]}
          noMatches={NO_BRANCH_MATCHES}
          disabled
          onChange={() => {}}
        />
      ))}
    </div>
  );
}

/** The source and the target, each refused with its reason as picked, and Swap between them. */
function BranchFields({
  project,
  choices,
  loading,
  source,
  target,
  onSource,
  onTarget,
  onSwap,
}: {
  readonly project: Project;
  readonly choices: PublishBranchChoices | undefined;
  readonly loading: boolean;
  readonly source: BranchChoice | undefined;
  readonly target: BranchChoice | undefined;
  readonly onSource: (choice: BranchChoice) => void;
  readonly onTarget: (choice: BranchChoice) => void;
  readonly onSwap: () => void;
}): ReactNode {
  if (loading) return <Skeleton height={64} />;
  const refusalOf = (branch: string): string | undefined =>
    choices?.branches.find(({ name }) => name === branch)?.refusal ?? undefined;
  return (
    <div className="publish-a-branch-branches">
      <div>
        <BranchPicker
          project={project}
          label={SOURCE_LABEL}
          placeholder={CHOOSE_A_BRANCH}
          value={source}
          onChange={onSource}
          disabledReasonOf={({ branch }) => refusalOf(branch)}
        />
        {choices?.sourceRefusal != null && (
          <p className="publish-a-branch-refusal" role="alert">
            {choices.sourceRefusal}
          </p>
        )}
      </div>
      <Button
        className="publish-a-branch-swap"
        variant="ghost"
        size="sm"
        type="button"
        aria-label={SWAP}
        title={SWAP}
        disabled={source === undefined}
        iconLeft={<Icon name="arrow-left-right" size={14} />}
        onClick={onSwap}
      />
      <div>
        <BranchPicker
          project={project}
          label={TARGET_LABEL}
          groups="branches"
          value={target}
          onChange={onTarget}
        />
        {choices?.targetRefusal != null && (
          <p className="publish-a-branch-refusal" role="alert">
            {choices.targetRefusal}
          </p>
        )}
      </div>
    </div>
  );
}

/** The Pipeline's Stages, ticked as the Project keeps them unless changed here. */
function StagesToRun({
  project,
  choices,
  ticks,
  onTick,
}: {
  readonly project: Project | undefined;
  readonly choices: PublishBranchChoices | undefined;
  readonly ticks: Readonly<Record<string, boolean>>;
  readonly onTick: (key: string, ticked: boolean) => void;
}): ReactNode {
  if (project === undefined || choices === undefined) return null;
  const { pipeline } = choices;
  if ("problem" in pipeline) {
    return (
      <Alert tone="danger" title={pipelineProblemTitle(project.name)}>
        <p>{pipeline.problem}</p>
        <Link to="/projects/$projectId/pipelines" params={{ projectId: project.id }}>
          {PIPELINE_SETTING_LINK}
        </Link>
      </Alert>
    );
  }
  return (
    <Field label={STAGES_LABEL} hint={pipeline.name}>
      <div className="publish-a-branch-stages">
        {pipeline.stages.map((stage) => (
          <Checkbox
            key={stage.key}
            label={stage.name}
            description={stage.alwaysRuns ? PUBLISH_ALWAYS_RUNS : undefined}
            checked={stage.alwaysRuns || (ticks[stage.key] ?? stage.ticked)}
            disabled={stage.alwaysRuns}
            onChange={(ticked) => onTick(stage.key, ticked)}
          />
        ))}
      </div>
      <p className="publish-a-branch-note">{UNTICKED_STAGES_NOTE}</p>
    </Field>
  );
}

/**
 * Fetches the chosen Project's remote once per opening, by the query the Branch pickers show, and
 * reads the window's choices again when it ends: until then they are what was known here.
 */
function useRemoteFetchedOnOpening(projectId: string): void {
  const queryClient = useQueryClient();
  const { isFetching, dataUpdatedAt } = useQuery({
    ...projectQueries.branches(projectId, { fetch: true }),
    enabled: projectId !== "",
    // Branches a picker elsewhere on the page fetched earlier don't stand in for this opening's.
    refetchOnMount: "always",
  });
  const fetchedAt = isFetching ? 0 : dataUpdatedAt;
  useEffect(() => {
    if (fetchedAt > 0) void readPublishBranchChoicesAgain(queryClient, projectId);
  }, [queryClient, projectId, fetchedAt]);
}

/**
 * Makes the Task. Started, queued or made but not started, the window closes with a notice that
 * links to the Task, and the board and the queue read again so its card shows at once.
 */
function usePublishing(onClose: () => void) {
  const queryClient = useQueryClient();
  const notices = useNotices();
  return useMutation({
    mutationFn: publishBranch,
    onSuccess: async (answer, input) => {
      const description = answer.startRefusal
        ? notStartedNotice(answer.startRefusal)
        : answer.queued
          ? queuedNotice(answer.queued.place, answer.queued.reasons)
          : undefined;
      notices.show({
        key: `publish-a-branch-${answer.task.id}`,
        title: publishingNotice(input.sourceBranch, input.targetBranch),
        description: (
          <>
            {description !== undefined && <p>{description}</p>}
            <Link to="/tasks/$taskId" params={{ taskId: answer.task.id }}>
              {OPEN_THE_TASK}
            </Link>
          </>
        ),
      });
      onClose();
      await Promise.all([
        queryClient.invalidateQueries(taskQueries.list()),
        queryClient.invalidateQueries(taskQueries.queue()),
      ]);
    },
  });
}
