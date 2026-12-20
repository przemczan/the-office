import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ManualWorkflow, Project, RefList } from "@the-office/contracts";
import {
  Alert,
  Badge,
  Button,
  Dialog,
  SearchableSelect,
  Select,
  type SearchableSelectOption,
} from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { ciRunQueries, startWorkflow } from "../../api/ci-runs.ts";
import { initiativeQueries, taskQueries } from "../../api/work.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { useToast } from "../../shell/toasts.tsx";
import { WorkflowInputControl, workflowInputValuesOf } from "../../shell/workflow-inputs.tsx";
import {
  CHOOSE_PROJECT,
  CHOOSE_WORKFLOW,
  CLEAR_REF,
  LOADING_WORKFLOWS,
  NO_PROJECT_TO_START_IN,
  NO_REF_MATCHES,
  noWorkflowOn,
  PROJECT_LABEL,
  REF_HINT,
  REF_LABEL,
  REF_PLACEHOLDER,
  START,
  START_A_WORKFLOW,
  START_A_WORKFLOW_HINT,
  START_REFUSED,
  startedToast,
  WORKFLOW_LABEL,
  whyStartDisabled,
} from "./ci-run-words.ts";
import { branchChoice, refOptionsOf, type RefChoice, type RefOption } from "./ref-choices.ts";

/** As many as the code host has: the select lists every match, in its groups. */
const EVERY_MATCH = Number.POSITIVE_INFINITY;

/**
 * Work › CI runs' Start a workflow: a workflow whose file declares a start by hand starts on a branch
 * or tag of the Project's repository, with one control per input its file there declares.
 */
export function StartWorkflowDialog({
  projects,
  presetProjectId,
  onClose,
}: {
  /** The Projects it can start in: those Work › CI runs lists. */
  readonly projects: readonly Project[];
  /** The Project it starts in, its choice hidden; undefined to choose one. */
  readonly presetProjectId?: string;
  readonly onClose: () => void;
}): ReactNode {
  const [chosenProjectId, setChosenProjectId] = useState<string | undefined>();
  const onlyProject = projects.length === 1 ? projects[0]?.id : undefined;
  const projectId = presetProjectId ?? chosenProjectId ?? onlyProject ?? "";
  const refs = useQuery({ ...ciRunQueries.refs(projectId), enabled: projectId !== "" });
  // The base branch until the user picks another; null once they clear it.
  const [chosenRef, setChosenRef] = useState<RefChoice | null | undefined>();
  const refChoice =
    chosenRef === undefined && refs.data !== undefined
      ? branchChoice(refs.data.baseBranch)
      : (chosenRef ?? undefined);
  const ref = refChoice?.ref ?? "";
  const workflows = useQuery({
    ...ciRunQueries.workflows(projectId, ref),
    enabled: projectId !== "" && ref !== "",
  });
  const [workflowId, setWorkflowId] = useState("");
  const workflow = workflows.data?.workflows.find(({ id }) => id === workflowId);
  // What the user entered, by input name, over the inputs' defaults; emptied on another workflow.
  const [entered, setEntered] = useState<Readonly<Record<string, string>>>({});
  const values = workflow ? workflowInputValuesOf(workflow, entered) : {};
  const missing = (workflow?.inputs ?? [])
    .filter(({ name, required }) => required && (values[name] ?? "").trim() === "")
    .map(({ name }) => name);
  const whyDisabled = whyStartDisabled({ ref, workflowChosen: workflow !== undefined, missing });

  const queryClient = useQueryClient();
  const showToast = useToast();
  const starting = useMutation({
    mutationFn: () => startWorkflow(projectId, workflowId, ref, values),
    onSuccess: async () => {
      showToast(startedToast(workflow?.name ?? workflowId, ref));
      onClose();
      await queryClient.invalidateQueries({ queryKey: ["ci-runs"] });
    },
  });
  const chooseWorkflow = (id: string): void => {
    setWorkflowId(id);
    setEntered({});
  };
  const chooseRef = (next: RefChoice | null): void => {
    setChosenRef(next);
    chooseWorkflow("");
  };
  const chooseProject = (next: string): void => {
    setChosenProjectId(next);
    setChosenRef(undefined);
    chooseWorkflow("");
  };

  return (
    <Dialog
      size="medium"
      keepsHeight
      title={START_A_WORKFLOW}
      onClose={onClose}
      actions={
        <Button
          loading={starting.isPending}
          disabled={whyDisabled !== undefined}
          title={whyDisabled}
          onClick={() => starting.mutate()}
        >
          {START}
        </Button>
      }
    >
      <div className="dialog-stack">
        <p className="dialog-text">{START_A_WORKFLOW_HINT}</p>
        {presetProjectId === undefined &&
          (projects.length === 0 ? (
            <p className="dialog-text">{NO_PROJECT_TO_START_IN}</p>
          ) : (
            <Select
              label={PROJECT_LABEL}
              placeholder={CHOOSE_PROJECT}
              value={projectId}
              options={projects.map(({ id, name }) => ({ value: id, label: name }))}
              onChange={chooseProject}
            />
          ))}
        {refs.error && <Alert tone="danger" title={refs.error.message} />}
        {refs.data?.problem != null && <Alert tone="warning" title={refs.data.problem} />}
        {projectId !== "" && (
          <RefSelect
            projectId={projectId}
            refs={refs.data}
            chosen={refChoice}
            onChange={chooseRef}
          />
        )}
        {/* Said once: without a sign-in both reads answer the same problem. */}
        {ref !== "" &&
          (refs.data?.problem == null || workflows.data?.problem !== refs.data.problem) && (
            <WorkflowChoice
              at={ref}
              loading={workflows.isPending}
              error={workflows.error}
              problem={workflows.data?.problem ?? null}
              workflows={workflows.data?.workflows ?? []}
              workflowId={workflowId}
              onChange={chooseWorkflow}
            />
          )}
        {workflow?.inputs.map((input) => (
          <WorkflowInputControl
            key={`${workflow.id}/${input.name}`}
            input={input}
            value={values[input.name] ?? ""}
            onChange={(value) => setEntered((before) => ({ ...before, [input.name]: value }))}
          />
        ))}
        {starting.error && <RefusalAlert title={START_REFUSED} error={starting.error} />}
      </div>
    </Dialog>
  );
}

function WorkflowChoice({
  at,
  loading,
  error,
  problem,
  workflows,
  workflowId,
  onChange,
}: {
  readonly at: string;
  readonly loading: boolean;
  readonly error: Error | null;
  readonly problem: string | null;
  readonly workflows: readonly ManualWorkflow[];
  readonly workflowId: string;
  readonly onChange: (workflowId: string) => void;
}): ReactNode {
  if (error) return <Alert tone="danger" title={error.message} />;
  if (loading) return <p className="dialog-text">{LOADING_WORKFLOWS}</p>;
  if (problem !== null) return <Alert tone="warning" title={problem} />;
  if (workflows.length === 0) return <p className="dialog-text">{noWorkflowOn(at)}</p>;
  return (
    <Select
      label={WORKFLOW_LABEL}
      placeholder={CHOOSE_WORKFLOW}
      value={workflowId}
      options={workflows.map(({ id, name }) => ({ value: id, label: name || id }))}
      onChange={onChange}
    />
  );
}

/**
 * Branch or tag: the code host's refs, grouped as the Branch picker groups a Project's branches, an
 * Initiative or a Task by its name with its branch, then the tags.
 */
function RefSelect({
  projectId,
  refs,
  chosen,
  onChange,
}: {
  readonly projectId: string;
  readonly refs: RefList | undefined;
  readonly chosen: RefChoice | undefined;
  readonly onChange: (choice: RefChoice | null) => void;
}): ReactNode {
  const initiatives = useQuery(initiativeQueries.list());
  const tasks = useQuery(taskQueries.list());
  const options = refOptionsOf({
    refs,
    initiatives: initiatives.data,
    tasks: tasks.data,
    projectId,
    chosen,
  });
  return (
    <SearchableSelect
      label={REF_LABEL}
      hint={REF_HINT}
      placeholder={REF_PLACEHOLDER}
      value={chosen?.value ?? ""}
      options={options.map(selectOptionOf)}
      clearLabel={CLEAR_REF}
      noMatches={NO_REF_MATCHES}
      limit={EVERY_MATCH}
      onChange={(value) => onChange(options.find((option) => option.value === value) ?? null)}
    />
  );
}

function selectOptionOf({
  value,
  label,
  group,
  branch,
  taskTitle,
  isBaseBranch,
}: RefOption): SearchableSelectOption {
  return {
    value,
    label,
    group,
    ...(branch !== undefined && {
      alsoMatches: [branch],
      line: <code className="start-workflow-ref-branch">{branch}</code>,
    }),
    ...(taskTitle !== undefined && { alsoMatches: [taskTitle], line: taskTitle }),
    ...(isBaseBranch === true && { aside: <Badge tone="neutral">base branch</Badge> }),
  };
}
