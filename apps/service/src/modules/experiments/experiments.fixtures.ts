import type {
  ExperimentEngine,
  ExperimentProject,
  ExperimentStaffing,
} from "./domain/experiment-problems.js";
import type { Experiment } from "./domain/experiment.js";
import type { ScoringPlace } from "./domain/scoring.js";
import { ExperimentCheckouts } from "./ports/experiment-checkouts.js";
import { ExperimentFireAlarm } from "./ports/experiment-fire-alarm.js";
import { ExperimentPeople } from "./ports/experiment-people.js";
import { ExperimentProjects } from "./ports/experiment-projects.js";

export const WINDOWS_ENGINE: ExperimentEngine = {
  engineId: "claude-max",
  name: "Claude Max",
  measure: { kind: "usage-windows", fiveHour: 38, sevenDay: 61 },
};

export const UNCAPPED_ENGINE: ExperimentEngine = {
  engineId: "claude-api",
  name: "Claude API",
  measure: { kind: "daily-cap", tokens: undefined, dollars: undefined },
};

export class ExperimentProjectsStandIn extends ExperimentProjects {
  readonly projects = new Map<string, ExperimentProject & { readonly folder: string }>();
  files: readonly string[] = [];

  find(projectId: string): Promise<ExperimentProject | undefined> {
    return Promise.resolve(this.projects.get(projectId));
  }

  folders(): Promise<readonly { name: string; folder: string }[]> {
    return Promise.resolve([...this.projects.values()]);
  }

  baseBranchFiles(): Promise<readonly string[]> {
    return Promise.resolve(this.files);
  }
}

/** Commands of a Project by their keys, each command line `run <key>`. */
export function commandsOf(...keys: readonly string[]): ExperimentProject["commands"] {
  return keys.map((key) => ({ key, name: key, commandLine: `run ${key}` }));
}

type CommandEnd = Awaited<ReturnType<ScoringPlace["run"]>>;

/** Runs nothing: each command line prints the outputs scripted for it in turn, the last for good. */
export class ExperimentCheckoutsStandIn extends ExperimentCheckouts {
  readonly outputs = new Map<string, readonly (string | CommandEnd)[]>();
  readonly ran: string[] = [];
  readonly removed: string[] = [];
  /** While set, a command runs until it is stopped. */
  hangs = false;

  openAtBase(): Promise<string> {
    return Promise.resolve("c0ffee");
  }

  placeOf(): ScoringPlace {
    return {
      run: async ({ commandLine, signal }) => {
        this.ran.push(commandLine);
        if (this.hangs) {
          await new Promise((resolve) => signal.addEventListener("abort", resolve));
          return { outcome: "stopped", exitCode: undefined, output: "" };
        }
        const [next = "", ...later] = this.outputs.get(commandLine) ?? [];
        if (later.length > 0) this.outputs.set(commandLine, later);
        return typeof next === "string" ? { outcome: "passed", exitCode: 0, output: next } : next;
      },
    };
  }

  remove({ id }: Experiment): Promise<void> {
    this.removed.push(id);
    return Promise.resolve();
  }
}

export class ExperimentFireAlarmStandIn extends ExperimentFireAlarm {
  on = false;
  private asap: () => void = () => undefined;
  private allClear: () => void = () => undefined;

  isOn(): Promise<boolean> {
    return Promise.resolve(this.on);
  }

  onSoundedAsap(listener: () => void): void {
    this.asap = listener;
  }

  onAllClear(listener: () => void): void {
    this.allClear = listener;
  }

  soundAsap(): void {
    this.on = true;
    this.asap();
  }

  giveAllClear(): void {
    this.on = false;
    this.allClear();
  }
}

/** Dana, the developer, who edits files, and Rae, the reviewer, who doesn't. */
export class ExperimentPeopleStandIn extends ExperimentPeople {
  implementer(): Promise<string | undefined> {
    return Promise.resolve("developer");
  }

  staffing(
    _projectId: string,
    { roleKey, engineId }: { readonly roleKey: string | null; readonly engineId: string | null },
  ): Promise<ExperimentStaffing> {
    const people = new Map([
      ["developer", { name: "Dana", editsFiles: true }],
      ["reviewer", { name: "Rae", editsFiles: false }],
    ]);
    const engines = [WINDOWS_ENGINE, UNCAPPED_ENGINE];
    return Promise.resolve({
      person: roleKey === null ? undefined : people.get(roleKey),
      engine: engines.find((each) => each.engineId === (engineId ?? WINDOWS_ENGINE.engineId)),
    });
  }
}
