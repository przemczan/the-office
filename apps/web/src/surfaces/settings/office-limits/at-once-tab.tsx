import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ACTIONS_AT_ONCE,
  OFFICE_WIDE_LIMIT_MAX,
  RUN_ENVIRONMENTS_AT_ONCE,
  TEST_INSTANCES_AT_ONCE,
} from "@the-office/contracts";
import { Alert, Stepper } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { actionRunQueries, changeActionSettings } from "../../../api/action-runs.ts";
import { nowQueries } from "../../../api/notifications.ts";
import {
  runEnvironmentOfficeLimitsQuery,
  runEnvironmentsInUseQuery,
} from "../../../api/run-environments.ts";
import { testInstanceQueries } from "../../../api/test-instances.ts";
import { changeOfficeWideLimit, officeWideLimitQuery } from "../../../api/work.ts";
import { SettingsProblem } from "../settings-card-parts.tsx";
import { InUsePanel, NowLine } from "./in-use-panel.tsx";
import { LimitCard, LimitRow } from "./limit-row.tsx";
import { TestInstanceProblems } from "./services-tab.tsx";
import {
  problemsOfRefusal,
  type SettingsProblem as Problem,
} from "./test-instance-settings-draft.ts";
import { UseMeter } from "./use-meter.tsx";
import { useRunEnvironmentLimitsSave, useTestInstanceSettingsSave } from "./whole-set-saves.ts";

export const FEWER_RUN_ENVIRONMENTS = "Fewer run environments than running Tasks";

/**
 * Run environments at once while it is below Running Tasks at once, when the warning shows and At
 * once's tab is marked; undefined otherwise.
 */
export function useFewerRunEnvironments(): number | undefined {
  const runEnvironments = useQuery(runEnvironmentOfficeLimitsQuery()).data?.runEnvironmentsAtOnce;
  const runningTasks = useQuery(officeWideLimitQuery()).data?.officeWideLimit;
  return runEnvironments !== undefined &&
    runningTasks !== undefined &&
    runEnvironments < runningTasks
    ? runEnvironments
    : undefined;
}

/** Settings › Office limits › At once: how many of each may run together, and how many do now. */
export function AtOnceTab(): ReactNode {
  return (
    <div className="limits-body">
      <div className="limits-cards">
        <AtOnceCard />
      </div>
      <AtOnceInUse />
    </div>
  );
}

/**
 * The At once card: Running Tasks at once, Run environments at once (with the warning under it
 * while it is the lower), Test instances at once and Actions at once, each saved at each step and
 * each beside how many are in use. The run environments' and the test instances' limits are saved
 * whole with the Services tab's fields (`whole-set-saves.ts`).
 */
export function AtOnceCard(): ReactNode {
  const queryClient = useQueryClient();
  const desks = useQuery(officeWideLimitQuery());
  const runEnvironments = useQuery(runEnvironmentOfficeLimitsQuery());
  const testInstances = useQuery(testInstanceQueries.settings());
  const actions = useQuery(actionRunQueries.settings());
  const now = useQuery(nowQueries.now());
  const runEnvironmentsInUse = useQuery(runEnvironmentsInUseQuery());
  const testInstancesInUse = useQuery(testInstanceQueries.inUse());
  const actionRunsInUse = useQuery(actionRunQueries.inUse());
  const savingDesks = useMutation({
    mutationFn: changeOfficeWideLimit,
    onSuccess: (saved) => queryClient.setQueryData(officeWideLimitQuery().queryKey, saved),
  });
  const savingActions = useMutation({
    mutationFn: changeActionSettings,
    onSuccess: (saved) => queryClient.setQueryData(actionRunQueries.settings().queryKey, saved),
  });
  const runEnvironmentSave = useRunEnvironmentLimitsSave();
  const testInstanceSave = useTestInstanceSettingsSave();
  const [testInstanceProblems, setTestInstanceProblems] = useState<readonly Problem[]>([]);
  const fewer = useFewerRunEnvironments();
  return (
    <LimitCard
      icon="gauge"
      title="At once"
      problems={
        <>
          <SettingsProblem title="The limit can't be read" error={desks.error} />
          <SettingsProblem title="The limit can't be saved" error={savingDesks.error} />
          <SettingsProblem
            title="The run environments' limits can't be read"
            error={runEnvironments.error}
          />
          <SettingsProblem
            title="The run environments' limits can't be saved"
            error={runEnvironmentSave.saving.error}
          />
          <SettingsProblem
            title="The test instances' limits can't be read"
            error={testInstances.error}
          />
          <TestInstanceProblems problems={testInstanceProblems} />
          <SettingsProblem title="Actions at once can't be read" error={actions.error} />
          <SettingsProblem title="Actions at once can't be saved" error={savingActions.error} />
        </>
      }
    >
      <LimitRow
        title="Running Tasks at once"
        notes={[
          "Talking is never limited: chats, consultations and Decisions don't take a desk.",
          "Lowering it lets running Tasks finish; nothing new starts until one ends.",
        ]}
        use={use(now.data?.desks.inUse, desks.data?.officeWideLimit, "desks in use")}
      >
        {desks.data && (
          <Stepper
            label="running Tasks at once"
            value={desks.data.officeWideLimit}
            min={1}
            max={OFFICE_WIDE_LIMIT_MAX}
            disabled={savingDesks.isPending}
            onChange={(officeWideLimit) => savingDesks.mutate(officeWideLimit)}
          />
        )}
      </LimitRow>
      <LimitRow
        title="Run environments at once"
        notes={[
          "A Stage past them waits for one to stop. Raising it lets a waiting Stage start at once.",
        ]}
        use={use(
          runEnvironmentsInUse.data?.inUse,
          runEnvironments.data?.runEnvironmentsAtOnce,
          "running",
        )}
      >
        {runEnvironments.data && (
          <Stepper
            label="run environments at once"
            value={runEnvironments.data.runEnvironmentsAtOnce}
            min={RUN_ENVIRONMENTS_AT_ONCE.min}
            max={RUN_ENVIRONMENTS_AT_ONCE.max}
            step={RUN_ENVIRONMENTS_AT_ONCE.step}
            disabled={runEnvironmentSave.busy}
            onChange={(runEnvironmentsAtOnce) =>
              runEnvironmentSave.saving.mutate({ runEnvironmentsAtOnce })
            }
          />
        )}
      </LimitRow>
      {fewer !== undefined && (
        <div className="limits-alert">
          <Alert tone="warning" title={FEWER_RUN_ENVIRONMENTS}>
            Running Tasks past {fewer} wait on their checks: they show &ldquo;Waiting for a run
            environment&rdquo; until one stops.
          </Alert>
        </div>
      )}
      <LimitRow
        title="Test instances at once"
        notes={[
          "Building, Installing and Running count, apart from run environments. Lowering it stops none: the next launch is refused until fewer are running.",
        ]}
        use={use(
          testInstancesInUse.data?.inUse,
          testInstances.data?.testInstancesAtOnce,
          "running",
        )}
      >
        {testInstances.data && (
          <Stepper
            label="test instances at once"
            value={testInstances.data.testInstancesAtOnce}
            min={TEST_INSTANCES_AT_ONCE.min}
            max={TEST_INSTANCES_AT_ONCE.max}
            disabled={testInstanceSave.busy}
            onChange={(testInstancesAtOnce) =>
              testInstanceSave.saving.mutate(
                { testInstancesAtOnce },
                {
                  onSuccess: () => setTestInstanceProblems([]),
                  onError: (error) => setTestInstanceProblems(problemsOfRefusal(error.message)),
                },
              )
            }
          />
        )}
      </LimitRow>
      <LimitRow
        title="Actions at once"
        notes={[
          "Project command runs of Actions. A Test target run counts as a test instance instead, a Workflow run toward neither. Lowering it stops none: the next start is refused until fewer are running.",
        ]}
        use={use(actionRunsInUse.data?.inUse, actions.data?.actionsAtOnce, "running")}
      >
        {actions.data && (
          <Stepper
            label="Actions at once"
            value={actions.data.actionsAtOnce}
            min={ACTIONS_AT_ONCE.min}
            max={ACTIONS_AT_ONCE.max}
            disabled={savingActions.isPending}
            onChange={(actionsAtOnce) => savingActions.mutate({ actionsAtOnce })}
          />
        )}
      </LimitRow>
    </LimitCard>
  );
}

/** Beside a limit's title, once both the use and the limit are read. */
function use(used: number | undefined, limit: number | undefined, words: string): ReactNode {
  return used !== undefined && limit !== undefined ? (
    <UseMeter used={used} limit={limit} words={words} />
  ) : undefined;
}

/** Beside the At once card: how many desks, run environments, test instances and runs are in use. */
function AtOnceInUse(): ReactNode {
  const desks = useQuery(officeWideLimitQuery()).data?.officeWideLimit;
  const runEnvironments = useQuery(runEnvironmentOfficeLimitsQuery()).data?.runEnvironmentsAtOnce;
  const testInstances = useQuery(testInstanceQueries.settings()).data?.testInstancesAtOnce;
  const actions = useQuery(actionRunQueries.settings()).data?.actionsAtOnce;
  const desksInUse = useQuery(nowQueries.now()).data?.desks.inUse;
  const runEnvironmentsInUse = useQuery(runEnvironmentsInUseQuery()).data?.inUse;
  const testInstancesInUse = useQuery(testInstanceQueries.inUse()).data?.inUse;
  const actionRunsInUse = useQuery(actionRunQueries.inUse()).data?.inUse;
  return (
    <InUsePanel
      label="In use"
      title="In use"
      note="Test instances and Action runs are counted apart from run environments."
    >
      <NowLine
        label="Desks in use"
        used={desksInUse}
        limit={desks}
        sub="Each running Task holds a desk."
      />
      <NowLine
        label="Run environments"
        used={runEnvironmentsInUse}
        limit={runEnvironments}
        sub="A running Task's run environment takes one while its Project's Run environment is On."
      />
      <NowLine
        label="Test instances"
        used={testInstancesInUse}
        limit={testInstances}
        sub="Building, Installing or Running."
      />
      <NowLine
        label="Action runs"
        used={actionRunsInUse}
        limit={actions}
        sub="Project command runs of Actions."
      />
    </InUsePanel>
  );
}
