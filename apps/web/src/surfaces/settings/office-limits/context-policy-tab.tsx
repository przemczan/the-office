import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  SIZE_THRESHOLD_TOKENS,
  STAGE_CONTEXT_LIMIT_TOKENS,
  stageContextLimitsSchema,
  type StageContextLimits,
} from "@the-office/contracts";
import { Stepper } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import {
  changeSizeThreshold,
  changeStageContextLimits,
  sizeThresholdQuery,
  stageContextLimitsQuery,
} from "../../../api/conversations.ts";
import { tokensShort } from "../../../shell/conversation/context-words.ts";
import { SettingsProblem } from "../settings-card-parts.tsx";
import { InUsePanel } from "./in-use-panel.tsx";
import { LimitCard, LimitRow } from "./limit-row.tsx";

const { softMin, gap, max, step } = STAGE_CONTEXT_LIMIT_TOKENS;

/**
 * Settings › Office limits › Context policy: the size threshold and the Agent Stage sessions' soft
 * and hard limits, beside a scale of where the limits fall.
 */
export function ContextPolicyTab(): ReactNode {
  const queryClient = useQueryClient();
  const threshold = useQuery(sizeThresholdQuery());
  const limits = useQuery(stageContextLimitsQuery());
  const savingThreshold = useMutation({
    mutationFn: changeSizeThreshold,
    onSuccess: (saved) => queryClient.setQueryData(sizeThresholdQuery().queryKey, saved),
  });
  const [refusal, setRefusal] = useState<Error | null>(null);
  const savingLimits = useMutation({
    mutationFn: changeStageContextLimits,
    onSuccess: (saved) => queryClient.setQueryData(stageContextLimitsQuery().queryKey, saved),
  });
  const current = limits.data?.stageContextLimits;
  // Each limit is stepped within the other's bounds and checked against the contract before it is
  // saved.
  const saveLimits = (next: StageContextLimits): void => {
    const checked = stageContextLimitsSchema.safeParse(next);
    if (!checked.success) {
      setRefusal(new Error(checked.error.issues[0]?.message ?? "These limits can't be saved."));
      return;
    }
    setRefusal(null);
    savingLimits.mutate(checked.data);
  };
  return (
    <div className="limits-body">
      <div className="limits-cards">
        <LimitCard
          icon="layers"
          title="Context policy"
          problems={
            <>
              <SettingsProblem title="The size threshold can't be read" error={threshold.error} />
              <SettingsProblem
                title="The size threshold can't be saved"
                error={savingThreshold.error}
              />
              <SettingsProblem title="The context limits can't be read" error={limits.error} />
              <SettingsProblem
                title="The context limits can't be saved"
                error={refusal ?? savingLimits.error}
              />
            </>
          }
        >
          <LimitRow
            title="Size threshold"
            notes={[
              "Once a Thread's cache has cooled, an hour after its last call, its next message starts a fresh session with a Brief if the conversation has added more than this since the session began.",
            ]}
          >
            {threshold.data && (
              <Stepper
                label="the size threshold"
                value={threshold.data.sizeThreshold}
                min={SIZE_THRESHOLD_TOKENS.min}
                max={SIZE_THRESHOLD_TOKENS.max}
                step={SIZE_THRESHOLD_TOKENS.step}
                format={tokensShort}
                disabled={savingThreshold.isPending}
                onChange={(sizeThreshold) => savingThreshold.mutate(sizeThreshold)}
              />
            )}
          </LimitRow>
          <p className="limit-row-note limit-row-after">
            It applies from each Thread&apos;s next message; a person&apos;s session default decides
            whether it is used.
          </p>
          <p className="limit-sub-head">Agent Stage sessions</p>
          <LimitRow
            title="Soft limit"
            notes={[
              `Past it a session is asked for a Handover note. At least ${tokensShort(softMin)}, and at least ${tokensShort(gap)} below the Hard limit.`,
            ]}
          >
            {current && (
              <Stepper
                label="the soft limit"
                value={current.soft}
                min={softMin}
                max={Math.min(max, current.hard - gap)}
                step={step}
                format={tokensShort}
                disabled={savingLimits.isPending}
                onChange={(soft) => saveLimits({ soft, hard: current.hard })}
              />
            )}
          </LimitRow>
          <LimitRow
            title="Hard limit"
            notes={[
              `Past it The Office stops the session's turn and asks for a Handover note at once. At most ${tokensShort(max)}.`,
            ]}
          >
            {current && (
              <Stepper
                label="the hard limit"
                value={current.hard}
                min={current.soft + gap}
                max={max}
                step={step}
                format={tokensShort}
                disabled={savingLimits.isPending}
                onChange={(hard) => saveLimits({ soft: current.soft, hard })}
              />
            )}
          </LimitRow>
        </LimitCard>
      </div>
      {current && (
        <InUsePanel
          label="Where the limits fall"
          title="An Agent Stage session"
          note={`Past ${tokensShort(current.soft)} the session is asked for a Handover note; past ${tokensShort(current.hard)} The Office stops its turn and asks for a Handover note at once. The Stage goes on in a fresh session either way.`}
        >
          <ContextScale limits={current} />
        </InUsePanel>
      )}
    </div>
  );
}

/** The step the scale's end is rounded up to. */
const SCALE_STEP = 50_000;

/**
 * The soft and hard limits on one scale from 0, a quarter past the hard limit: short numbers at
 * the marks (the soft's ends at its mark, the hard's starts at its own, so they never meet), what
 * each does in a legend under them.
 */
function ContextScale({ limits }: { readonly limits: StageContextLimits }): ReactNode {
  const end = Math.ceil((limits.hard * 1.25) / SCALE_STEP) * SCALE_STEP;
  const soft = (limits.soft / end) * 100;
  const hard = (limits.hard / end) * 100;
  return (
    <div className="context-scale">
      <div aria-hidden="true">
        <div className="context-scale-track">
          <span className="context-scale-before" style={{ width: `${soft}%` }} />
          <span
            className="context-scale-between"
            style={{ left: `${soft}%`, width: `${hard - soft}%` }}
          />
        </div>
        <div className="context-scale-labels">
          <i className="context-scale-tick" style={{ left: `${soft}%` }} />
          <i className="context-scale-tick" style={{ left: `${hard}%` }} />
          <span className="context-scale-soft" style={{ left: `max(${soft}%, 2.5em)` }}>
            {tokensShort(limits.soft)}
          </span>
          <span className="context-scale-hard" style={{ left: `max(${hard}%, 3em)` }}>
            {tokensShort(limits.hard)}
          </span>
        </div>
      </div>
      <p className="context-scale-legend">
        <b>{tokensShort(limits.soft)}</b> Soft limit: asked for a Handover note ·{" "}
        <b>{tokensShort(limits.hard)}</b> Hard limit: turn stopped, Handover note asked
      </p>
    </div>
  );
}
