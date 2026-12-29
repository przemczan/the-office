import { useQuery } from "@tanstack/react-query";
import {
  ANDROID_EMULATOR_IDLE_MINUTES,
  type AndroidEmulatorWorkstation,
  type WorkstationCheck,
} from "@the-office/contracts";
import { Badge, Icon, Stepper } from "@the-office/ui";
import type { ReactNode } from "react";
import { deviceQueries } from "../../../api/devices.ts";
import { BlockLoader } from "../../../shell/block-loader.tsx";
import { CardProblem } from "../../../shell/card-parts.tsx";
import { LimitCard, LimitRow } from "./limit-row.tsx";
import { idleWords } from "./test-instance-settings-draft.ts";
import { useAndroidEmulatorSettingsSave } from "./whole-set-saves.ts";

/** Each line's name; the one of a Docker Compose install is its words alone. */
const CHECK_NAMES: Readonly<Record<WorkstationCheck["what"], string | undefined>> = {
  installation: undefined,
  sdk: "Android SDK",
  emulator: "Emulator",
  versions: "Android versions",
  virtualization: "Virtualization",
  guard: "The emulator's guard",
};

/** What is found that is a path, drawn as one. */
const PATHS: ReadonlySet<WorkstationCheck["what"]> = new Set(["sdk", "virtualization"]);

/**
 * The Android emulators card (spec screens/settings.md, "Services"; 2.13.1): their Idle time, sent
 * with Android emulators at once as cached, and what this computer has to run one, read each time
 * the tab opens. An Office installed with Docker Compose can't run one, so it shows that line alone.
 */
export function AndroidEmulatorsCard(): ReactNode {
  const read = useQuery(deviceQueries.emulatorSettings());
  const workstation = useQuery(deviceQueries.emulatorWorkstation());
  const { saving, busy } = useAndroidEmulatorSettingsSave();
  const checks = workstation.data?.checks;
  const withCompose = checks?.some(({ what }) => what === "installation") === true;
  return (
    <LimitCard
      icon="smartphone"
      title="Android emulators"
      badge={checks && <ReadyBadge checks={checks} />}
      problems={
        <>
          <CardProblem title="The Android emulators' Idle time can't be read" error={read.error} />
          <CardProblem
            title="The Android emulators' Idle time can't be saved"
            error={saving.error}
          />
          <CardProblem title="This computer can't be looked at" error={workstation.error} />
        </>
      }
    >
      {!withCompose && (
        <LimitRow
          title="Idle time"
          notes={[
            "An emulator no command used for this long is shut down. Watching its screen isn't use.",
          ]}
        >
          {read.data && (
            <Stepper
              label="the Android emulators' Idle time"
              value={read.data.idleMinutes}
              min={ANDROID_EMULATOR_IDLE_MINUTES.min}
              max={ANDROID_EMULATOR_IDLE_MINUTES.max}
              step={ANDROID_EMULATOR_IDLE_MINUTES.step}
              format={idleWords}
              disabled={busy}
              onChange={(idleMinutes) => saving.mutate({ idleMinutes })}
            />
          )}
        </LimitRow>
      )}
      <div className="limit-row">
        <div className="limit-row-words">
          <div className="limit-row-title">
            <b>On this computer</b>
          </div>
          {workstation.data ? (
            <WorkstationChecks workstation={workstation.data} />
          ) : (
            workstation.isPending && (
              <BlockLoader shape="rows" count={5} label="Looking at what this computer has…" />
            )
          )}
        </div>
      </div>
    </LimitCard>
  );
}

function ReadyBadge({ checks }: { readonly checks: readonly WorkstationCheck[] }): ReactNode {
  return checks.some(({ missing }) => missing !== null) ? (
    <Badge size="sm" tone="warning">
      Something is missing
    </Badge>
  ) : (
    <Badge size="sm" tone="success">
      Ready
    </Badge>
  );
}

function WorkstationChecks({
  workstation: { checks, versions },
}: {
  readonly workstation: AndroidEmulatorWorkstation;
}): ReactNode {
  return (
    <ul className="workstation-checks" aria-label="On this computer">
      {checks.map((check) => {
        const state = stateOf(check);
        const name = CHECK_NAMES[check.what];
        return (
          <li key={check.what} className="workstation-check" data-state={state}>
            <Icon name={CHECK_ICONS[state]} size={14} />
            {name !== undefined && <b>{name}</b>}
            <span className="workstation-check-words">
              {check.found === null ? (
                (check.missing ?? "Not looked for yet.")
              ) : check.what === "versions" ? (
                versions.map((version) => <span key={version}>{version}</span>)
              ) : PATHS.has(check.what) ? (
                <code>{check.found}</code>
              ) : (
                check.found
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

type CheckState = "found" | "missing" | "not-looked-for";

const CHECK_ICONS: Readonly<Record<CheckState, string>> = {
  found: "check",
  missing: "triangle-alert",
  "not-looked-for": "clock",
};

function stateOf({ found, missing }: WorkstationCheck): CheckState {
  if (found !== null) return "found";
  return missing === null ? "not-looked-for" : "missing";
}
