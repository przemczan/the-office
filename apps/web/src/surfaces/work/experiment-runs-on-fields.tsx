import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ExperimentSetup } from "@the-office/contracts";
import { Select } from "@the-office/ui";
import type { ReactNode } from "react";
import { engineSettingsQuery } from "../../api/engine.ts";
import { experimentQueries } from "../../api/experiments.ts";
import { roleQueries } from "../../api/people.ts";
import { personName } from "../../shell/person-name.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { uncappedEngines } from "../../shell/usage-cap/cap-readings.ts";
import { UsageCapSliders } from "../../shell/usage-cap/usage-cap-sliders.tsx";

type RunsOn = Pick<ExperimentSetup, "roleKey" | "engineId" | "usageCap">;

/** The set-up window's part "Who runs the tries" (spec screens/experiments.md). */
export function ExperimentRunsOnFields({
  projectId,
  runsOn,
  errors,
  onChange,
}: {
  readonly projectId: string;
  readonly runsOn: RunsOn;
  /** Why a field was refused, if it was. */
  readonly errors: Readonly<Partial<Record<"roleKey" | "engineId", string>>>;
  readonly onChange: (changed: Partial<RunsOn>) => void;
}): ReactNode {
  const { roleKey, engineId, usageCap } = runsOn;
  const roles = useQuery(roleQueries.list()).data ?? [];
  const listed = useQuery(engineSettingsQuery()).data?.engines ?? [];
  const { data, error } = useQuery(experimentQueries.engine(projectId, roleKey, engineId));
  // The one chosen stays listed when their Role no longer edits files, so the refusal names them.
  const people = roles.filter(({ key, card }) => card.permissionProfile.edit || key === roleKey);
  const engines = data?.engine ? [data.engine] : [];
  return (
    <>
      <Select
        label="Person"
        hint="Anyone whose Role edits files."
        placeholder="Choose a person"
        error={errors.roleKey}
        options={people.map((role) => ({ value: role.key, label: personName(role) }))}
        value={roleKey ?? ""}
        onChange={(chosen) => onChange({ roleKey: chosen === "" ? null : chosen })}
      />
      <Select
        label="Engine"
        error={errors.engineId}
        options={[
          { value: "", label: "As in the Project" },
          ...listed.map(({ id, name }) => ({ value: id, label: name })),
        ]}
        value={engineId ?? ""}
        onChange={(chosen) => onChange({ engineId: chosen === "" ? null : chosen })}
      />
      {error && <RefusalAlert title="Its engine can't be read" error={error} />}
      <UsageCapSliders
        engines={engines}
        usageCap={usageCap}
        onChange={(changed) => onChange({ usageCap: changed })}
      />
      {uncappedEngines(engines).map((name) => (
        <p key={name} className="dialog-text">
          {name} has no usage windows and no Daily cap, so only a budget in tokens caps this
          Experiment. <Link to="/settings/office-limits">Settings › Office limits</Link>
        </p>
      ))}
    </>
  );
}
