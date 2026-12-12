import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { EngineId, QueuedOnNow, UsageMeasure, UsageSettings } from "@the-office/contracts";
import { Alert, Checkbox } from "@the-office/ui";
import type { ReactNode } from "react";
import { engineSettingsQuery } from "../../../api/engine.ts";
import { nowQueries } from "../../../api/notifications.ts";
import { changeUsageMeasure, usageSettingsQuery, usageTodayQuery } from "../../../api/work.ts";
import { ENGINE_KIND_LABELS } from "../../../shell/engine-words.ts";
import { timeMarkWords } from "../../../shell/time.ts";
import { useToast } from "../../../shell/toasts.tsx";
import { useEngineName } from "../../../shell/use-engine-name.ts";
import { MEASURE_LABELS, MEASURES } from "../../../shell/work/usage-estimate-words.ts";
import { SettingsProblem } from "../settings-card-parts.tsx";
import { EngineCapsCard } from "./engine-caps-card.tsx";
import type { EngineCapsDrafts } from "./engine-caps-drafts.ts";
import { LimitCard } from "./limit-row.tsx";
import { measuresSavedWords, waitingForCapWords, type EngineUse } from "./usage-caps-words.ts";
import { savedCapsOf } from "./usage-settings-save.ts";

const CAPS_RULE =
  "A Start that would pass a cap waits in the queue until the cap resets, unless a Stand-in Engine has room (Window caps only) or every cap it would pass resets within the prompt cache's hour. Empty is no cap.";

/**
 * Settings › Office limits › Usage: the measures a Usage estimate is given in, saved as each is
 * ticked; the Tasks a cap holds in the queue; and a card per engine with its caps, each saving on
 * its own. The drafts live in the section, so they stay while another tab is open.
 */
export function UsageTab({ caps }: { readonly caps: EngineCapsDrafts }): ReactNode {
  const read = useQuery(usageSettingsQuery());
  return (
    <div className="limits-body" data-single="">
      <div className="limits-cards">
        {caps.saved && <MeasuresCard saved={caps.saved} />}
        <SettingsProblem title="The usage settings can't be read" error={read.error} />
        <WaitingForCaps />
        {caps.saved && <EngineCaps caps={caps} saved={caps.saved} />}
      </div>
    </div>
  );
}

function MeasuresCard({ saved }: { readonly saved: UsageSettings }): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const saving = useMutation({
    mutationFn: ({ measure, ticked }: { measure: UsageMeasure; ticked: boolean }) =>
      changeUsageMeasure(measure, ticked),
    onSuccess: (result) => {
      queryClient.setQueryData(usageSettingsQuery().queryKey, result);
      showToast(
        measuresSavedWords(
          MEASURES.filter((measure) => result.measures.includes(measure)).map(
            (measure) => MEASURE_LABELS[measure],
          ),
        ),
      );
    },
  });
  return (
    <LimitCard
      icon="battery-medium"
      title="Usage estimates in"
      problems={<SettingsProblem title="The measures weren't saved" error={saving.error} />}
    >
      <p className="limit-row-note">
        A Ready Task shows what its Pipeline is expected to use in each ticked measure, and only a
        ticked measure&apos;s caps hold a Start. With none ticked, no estimate is made.
      </p>
      <div className="measure-chips" role="group" aria-label="Usage estimates in">
        {MEASURES.map((measure) => (
          <span key={measure} className="measure-chip">
            <Checkbox
              label={MEASURE_LABELS[measure]}
              checked={saved.measures.includes(measure)}
              disabled={saving.isPending}
              onChange={(ticked) => saving.mutate({ measure, ticked })}
            />
          </span>
        ))}
      </div>
    </LimitCard>
  );
}

/** The Tasks the queue holds for a cap, each with what holds it. */
function WaitingForCaps(): ReactNode {
  const queue = useQuery(nowQueries.now()).data?.queue ?? [];
  const waiting = queue.filter(({ usageShortReasons }) => usageShortReasons.length > 0);
  if (waiting.length === 0) return null;
  return (
    <div className="limits-alert">
      <Alert tone="warning" title={waitingForCapWords(waiting.length)}>
        <ul className="limits-waiting">
          {waiting.map((task) => (
            <WaitingTask key={task.taskId} task={task} />
          ))}
        </ul>
      </Alert>
    </div>
  );
}

function WaitingTask({ task }: { readonly task: QueuedOnNow }): ReactNode {
  const reasons = [...new Set(task.usageShortReasons.map((reason) => timeMarkWords(reason)))];
  return (
    <li>
      <Link to="/tasks/$taskId" params={{ taskId: task.taskId }}>
        {task.title}
      </Link>
      {` · ${reasons.join(" · ")}`}
    </li>
  );
}

function EngineCaps({
  caps,
  saved,
}: {
  readonly caps: EngineCapsDrafts;
  readonly saved: UsageSettings;
}): ReactNode {
  const engineName = useEngineName();
  const engines = useQuery(engineSettingsQuery()).data?.engines;
  const usageWindows = useQuery(nowQueries.now()).data?.usageWindows;
  const today = useQuery(usageTodayQuery()).data;
  const engineUseOf = (engineId: EngineId): EngineUse => {
    const windows = usageWindows?.find((each) => each.engineId === engineId);
    return {
      windows: windows ? { fiveHour: windows.fiveHour, sevenDay: windows.sevenDay } : null,
      today: today?.engines.find((each) => each.engineId === engineId),
      todayResetsAt: today?.resetsAt,
    };
  };
  const kindOf = (engineId: EngineId): string | undefined => {
    const engine = engines?.find(({ id }) => id === engineId);
    return engine && ENGINE_KIND_LABELS[engine.kind];
  };
  return (
    <>
      <div className="limits-section-label">
        <h3>Caps</h3>
        <p>Each engine saves on its own.</p>
      </div>
      <p className="limit-row-note limits-caps-rule">{CAPS_RULE}</p>
      <div className="engine-caps-grid">
        {caps.drafts.map((drafted) => (
          <EngineCapsCard
            key={drafted.engineId}
            name={engineName(drafted.engineId)}
            kind={kindOf(drafted.engineId)}
            drafted={drafted}
            saved={savedCapsOf(saved, drafted.engineId)}
            measures={saved.measures}
            use={engineUseOf(drafted.engineId)}
            onChange={caps.change}
            onDiscard={() => caps.discard(drafted.engineId)}
            onSaved={(result) => caps.afterSave(drafted.engineId, result)}
          />
        ))}
      </div>
    </>
  );
}
