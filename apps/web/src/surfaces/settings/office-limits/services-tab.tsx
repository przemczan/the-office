import { useQuery } from "@tanstack/react-query";
import {
  gigabytesOf,
  IDLE_TIME_MINUTES,
  MEMORY_PER_SERVICE_MEGABYTES,
  PROCESSES_PER_SERVICE,
  type CpuLimitChoice,
  type RunEnvironmentOfficeLimits,
} from "@the-office/contracts";
import { Alert, Input, SegmentedControl, Stepper } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { runEnvironmentOfficeLimitsQuery } from "../../../api/run-environments.ts";
import { testInstanceQueries } from "../../../api/test-instances.ts";
import { CardProblem } from "../../../shell/card-parts.tsx";
import { AndroidEmulatorsCard } from "./android-emulators-card.tsx";
import { InUsePanel, NowFigure } from "./in-use-panel.tsx";
import { LimitCard, LimitRow } from "./limit-row.tsx";
import {
  idleWords,
  portCountWords,
  portDraftsOf,
  problemsOfRefusal,
  settingsWithPorts,
  type PortDrafts,
  type SettingsProblem as Problem,
} from "./test-instance-settings-draft.ts";
import { useRunEnvironmentLimitsSave, useTestInstanceSettingsSave } from "./whole-set-saves.ts";

const CHOICES: readonly { readonly value: CpuLimitChoice; readonly label: string }[] = [
  { value: "automatic", label: "Automatic" },
  { value: "fixed", label: "Fixed" },
];

/** Idle time steps by 5 minutes. */
const IDLE_STEP = 5;

/** Settings › Office limits › Services: what each run environment, test instance and emulator gets. */
export function ServicesTab(): ReactNode {
  return (
    <div className="limits-body">
      <div className="limits-cards">
        <RunEnvironmentsCard />
        <TestInstancesCard />
        <AndroidEmulatorsCard />
      </div>
      <ThisComputer />
    </div>
  );
}

/**
 * The Run environments card: the CPUs, memory and processes every run environment's services get.
 * Each change saves the whole set with its one value changed, the rest as cached.
 */
function RunEnvironmentsCard(): ReactNode {
  const read = useQuery(runEnvironmentOfficeLimitsQuery());
  const { saving, busy } = useRunEnvironmentLimitsSave();
  const shown = read.data;
  return (
    <LimitCard
      icon="cpu"
      title="Run environments"
      foot="A change applies from each run environment's next start; running ones keep their limits."
      problems={
        <>
          <CardProblem title="The run environments' limits can't be read" error={read.error} />
          <CardProblem title="The run environments' limits can't be saved" error={saving.error} />
        </>
      }
    >
      <LimitRow title="CPUs per run environment" notes={shown ? [cpuWords(shown)] : []}>
        {shown && (
          <div className="cpu-limit-controls">
            <SegmentedControl
              size="sm"
              options={[...CHOICES]}
              value={shown.cpuLimit}
              onChange={(choice) => {
                if (choice === shown.cpuLimit || busy) return;
                saving.mutate({ cpuLimit: choice === "fixed" ? "fixed" : "automatic" });
              }}
            />
            {shown.cpuLimit === "fixed" && (
              <Stepper
                label="the CPUs per service"
                value={Math.min(shown.fixedCpus, shown.hostCores)}
                min={1}
                max={shown.hostCores}
                format={cpusWords}
                disabled={busy}
                onChange={(fixedCpus) => saving.mutate({ fixedCpus })}
              />
            )}
          </div>
        )}
      </LimitRow>
      <LimitRow
        title="Memory per service"
        notes={["The most memory each service may use, with no swap."]}
      >
        {shown && (
          <Stepper
            label="the memory per service"
            value={shown.memoryMegabytes}
            min={MEMORY_PER_SERVICE_MEGABYTES.min}
            max={MEMORY_PER_SERVICE_MEGABYTES.max}
            step={MEMORY_PER_SERVICE_MEGABYTES.step}
            format={gigabytesOf}
            disabled={busy}
            onChange={(memoryMegabytes) => saving.mutate({ memoryMegabytes })}
          />
        )}
      </LimitRow>
      <LimitRow
        title="Processes per service"
        notes={["The most processes each service may run at once."]}
      >
        {shown && (
          <Stepper
            label="the processes per service"
            value={shown.processes}
            min={PROCESSES_PER_SERVICE.min}
            max={PROCESSES_PER_SERVICE.max}
            step={PROCESSES_PER_SERVICE.step}
            disabled={busy}
            onChange={(processes) => saving.mutate({ processes })}
          />
        )}
      </LimitRow>
    </LimitCard>
  );
}

function cpuWords({ cpuLimit, hostCores, automatic }: RunEnvironmentOfficeLimits): string {
  return cpuLimit === "automatic"
    ? `Automatic follows this computer's cores: the checks get ${automatic.checksCpus} of its ` +
        `${hostCores}, Postgres and other services ${automatic.otherServicesCpus} each. One ` +
        "running Task can use the idle cores; two share them."
    : `Every service gets the same fixed number, up to this computer's ${hostCores} cores.`;
}

function cpusWords(cpus: number): string {
  return cpus === 1 ? "1 CPU" : `${cpus} CPUs`;
}

/**
 * The Test instances card: Idle time and the Proxy ports (spec screens/settings.md, "Office
 * limits"). Each change sends the whole set, the rest as cached: a stepper at each step, a port when
 * its field loses focus or on Enter. A refusal shows under the card, naming the field, which it
 * marks.
 */
function TestInstancesCard(): ReactNode {
  const read = useQuery(testInstanceQueries.settings());
  const { saving, busy } = useTestInstanceSettingsSave();
  const [problems, setProblems] = useState<readonly Problem[]>([]);
  // The ports as typed, until saved; undefined follows what the service has.
  const [typedPorts, setTypedPorts] = useState<PortDrafts>();
  const shown = read.data;
  const save = (changed: Parameters<typeof saving.mutate>[0]): void => {
    if (busy) return;
    saving.mutate(changed, {
      onSuccess: () => {
        setProblems([]);
        setTypedPorts(undefined);
      },
      onError: (error) => setProblems(problemsOfRefusal(error.message)),
    });
  };
  const ports = typedPorts ?? (shown && portDraftsOf(shown));
  const savePorts = (): void => {
    if (shown === undefined || typedPorts === undefined) return;
    const asked = settingsWithPorts(shown, typedPorts);
    if (asked === undefined) {
      setTypedPorts(undefined);
      setProblems([]);
    } else if ("problems" in asked) {
      setProblems(asked.problems);
    } else {
      const { firstProxyPort, lastProxyPort } = asked.settings;
      save({ firstProxyPort, lastProxyPort });
    }
  };
  const marked = (field: Problem["field"]): boolean =>
    problems.some((problem) => problem.field === field);
  const count = ports && portCountWords(ports);
  return (
    <LimitCard
      icon="flask-conical"
      title="Test instances"
      foot="Running instances keep their port."
      problems={
        <>
          <TestInstanceProblems problems={problems} />
          <CardProblem title="The test instances' limits can't be read" error={read.error} />
        </>
      }
    >
      <LimitRow
        title="Idle time"
        notes={["A running test instance stops after this long with no request."]}
      >
        {shown && (
          <Stepper
            label="the test instances' Idle time"
            value={shown.idleMinutes}
            min={IDLE_TIME_MINUTES.min}
            max={IDLE_TIME_MINUTES.max}
            step={IDLE_STEP}
            format={idleWords}
            disabled={busy}
            onChange={(idleMinutes) => save({ idleMinutes })}
          />
        )}
      </LimitRow>
      <LimitRow
        title="Proxy ports"
        notes={[
          `Each running test instance is opened at one of these ports on ${window.location.hostname}. To reach them from another device on your network, The Office must listen on its LAN address and its firewall must let these ports in.`,
        ]}
      >
        {ports && (
          <div className="proxy-ports">
            <PortField
              label="First proxy port"
              value={ports.first}
              marked={marked("firstProxyPort")}
              disabled={busy}
              onType={(first) => setTypedPorts({ ...ports, first })}
              onDone={savePorts}
            />
            <span aria-hidden="true">–</span>
            <PortField
              label="Last proxy port"
              value={ports.last}
              marked={marked("lastProxyPort")}
              disabled={busy}
              onType={(last) => setTypedPorts({ ...ports, last })}
              onDone={savePorts}
            />
            <span className="proxy-ports-count">{problems.length === 0 ? count : undefined}</span>
          </div>
        )}
      </LimitRow>
    </LimitCard>
  );
}

/** What is wrong with the test instances' set, each problem naming its field. */
export function TestInstanceProblems({
  problems,
}: {
  readonly problems: readonly Problem[];
}): ReactNode {
  return (
    problems.length > 0 && (
      <div className="card-problem">
        <Alert tone="danger" title="The test instances' limits can't be saved">
          {problems.map(({ words }) => (
            <p key={words}>{words}</p>
          ))}
        </Alert>
      </div>
    )
  );
}

/**
 * A Proxy port's field, saved when it loses focus or on Enter; marked when a refusal names it. Its
 * blur is heard around it, so the design system's own focus ring still goes.
 */
function PortField({
  label,
  value,
  marked,
  disabled,
  onType,
  onDone,
}: {
  readonly label: string;
  readonly value: string;
  readonly marked: boolean;
  readonly disabled: boolean;
  readonly onType: (typed: string) => void;
  readonly onDone: () => void;
}): ReactNode {
  return (
    <span className="proxy-port" onBlur={onDone}>
      <Input
        size="sm"
        inputMode="numeric"
        aria-label={label}
        aria-invalid={marked}
        value={value}
        disabled={disabled}
        style={marked ? { width: 84, borderColor: "var(--danger)" } : { width: 84 }}
        onChange={(event) => onType(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") onDone();
        }}
      />
    </span>
  );
}

/** Beside the Services cards: this computer's cores, what Automatic gives, and the Proxy ports. */
function ThisComputer(): ReactNode {
  const limits = useQuery(runEnvironmentOfficeLimitsQuery()).data;
  const settings = useQuery(testInstanceQueries.settings()).data;
  if (limits === undefined && settings === undefined) return null;
  return (
    <InUsePanel label="This computer" title="This computer">
      {limits && (
        <>
          <NowFigure label="Cores" figure={limits.hostCores} />
          <NowFigure
            label="Automatic gives"
            figure={limits.automatic.checksCpus}
            detail={`checks · ${limits.automatic.otherServicesCpus} each other service`}
          />
        </>
      )}
      {settings && (
        <NowFigure
          label="Proxy ports"
          figure={settings.lastProxyPort - settings.firstProxyPort + 1}
          detail={`on ${window.location.hostname}`}
        />
      )}
    </InUsePanel>
  );
}
