import type {
  ExperimentEngine,
  ExperimentProject,
  ExperimentStaffing,
} from "./domain/experiment-problems.js";
import type { Experiment } from "./domain/experiment.js";
import { ExperimentRefused } from "./domain/experiment-refused.js";
import type { ScoringPlace } from "./domain/scoring.js";
import type { TaskOfTry } from "./domain/try-task.js";
import {
  ExperimentAgents,
  type AgentAtWork,
  type AgentRequest,
  type AgentTurn,
} from "./ports/experiment-agents.js";
import {
  ExperimentCheckouts,
  type FitOnBase,
  type VersionChanges,
  type VersionSinceStart,
} from "./ports/experiment-checkouts.js";
import { ExperimentTasks, type TaskToMake } from "./ports/experiment-tasks.js";
import { ExperimentRoom } from "./ports/experiment-room.js";
import {
  ExperimentUsageCaps,
  type UsageHold,
  type UsageWeighing,
} from "./ports/experiment-usage-caps.js";
import { FinalCheckCheckouts, type FinalCheckVersion } from "./ports/final-check-checkouts.js";
import { ExperimentFireAlarm } from "./ports/experiment-fire-alarm.js";
import { ExperimentPeople, type StaffingReader } from "./ports/experiment-people.js";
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

  filesAt(): Promise<readonly string[]> {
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
  readonly freed: string[] = [];
  /** What each version changed since the one it was recorded on; a version not named, `src/a.ts`. */
  readonly changed = new Map<string, readonly string[]>();
  fit: FitOnBase = { baseBranch: "main", newCommits: 0, conflictedFiles: [] };
  /** The version kept for each Task's branch to start with, by the Task's id. */
  readonly startingChanges = new Map<string, VersionSinceStart>();
  /** While set, a version recorded has changed nothing. */
  unchanged = false;
  /** While set, a command runs until it is stopped. */
  hangs = false;

  openAtBase(): Promise<string> {
    return Promise.resolve("c0ffee");
  }

  openAt(): Promise<void> {
    return Promise.resolve();
  }

  isOpen(): Promise<boolean> {
    return Promise.resolve(true);
  }

  setTo(): Promise<{ readonly installStands: boolean }> {
    return Promise.resolve({ installStands: true });
  }

  /** The version's commit is `try-<name>`. */
  recordVersion(
    _experiment: Experiment,
    { name, parent }: { readonly name: string; readonly parent: string },
  ): Promise<string> {
    return Promise.resolve(this.unchanged ? parent : `try-${name}`);
  }

  changedPaths(_experiment: Experiment, _from: string, to: string): Promise<readonly string[]> {
    return Promise.resolve(this.changed.get(to) ?? ["src/a.ts"]);
  }

  changesBetween(_experiment: Experiment, from: string, to: string): Promise<VersionChanges> {
    return Promise.resolve({ files: [], diff: `${from}..${to}`, diffCut: false });
  }

  fitOnBase(): Promise<FitOnBase> {
    return Promise.resolve(this.fit);
  }

  keepAsStartingChange(
    _experiment: Experiment,
    { startedFrom, commit }: VersionSinceStart,
    { taskId }: { readonly taskId: string },
  ): Promise<void> {
    this.startingChanges.set(taskId, { startedFrom, commit });
    return Promise.resolve();
  }

  dropStartingChange(_experiment: Experiment, taskId: string): Promise<void> {
    this.startingChanges.delete(taskId);
    return Promise.resolve();
  }

  removeVersions(): Promise<void> {
    return Promise.resolve();
  }

  placeOf(): ScoringPlace {
    return {
      installed: () => Promise.resolve(),
      run: async ({ commandLine, signal }) => {
        this.ran.push(commandLine);
        if (this.hangs) {
          if (!signal.aborted) {
            await new Promise((resolve) => signal.addEventListener("abort", resolve));
          }
          return { outcome: "stopped", exitCode: undefined, output: "" };
        }
        const [next = "", ...later] = this.outputs.get(commandLine) ?? [];
        if (later.length > 0) this.outputs.set(commandLine, later);
        return typeof next === "string" ? { outcome: "passed", exitCode: 0, output: next } : next;
      },
    };
  }

  freeRunEnvironment({ id }: Experiment): Promise<void> {
    this.freed.push(id);
    return Promise.resolve();
  }

  remove({ id }: Experiment): Promise<void> {
    this.removed.push(id);
    return Promise.resolve();
  }
}

/** Keeps the Tasks made; one with no title is refused, as Work refuses it. */
export class ExperimentTasksStandIn extends ExperimentTasks {
  readonly made: (TaskToMake & TaskOfTry)[] = [];
  readonly forgotten: string[] = [];

  make(task: TaskToMake): Promise<TaskOfTry> {
    if (task.title === "") return Promise.reject(new ExperimentRefused(["Give the Task a title."]));
    const made = { ...task, state: "backlog", createdAt: new Date() } as const;
    this.made.push(made);
    return Promise.resolve(made);
  }

  of(experimentId: string): Promise<readonly TaskOfTry[]> {
    return Promise.resolve(this.made.filter(({ experiment }) => experiment.id === experimentId));
  }

  forget(experimentId: string): Promise<void> {
    this.forgotten.push(experimentId);
    return Promise.resolve();
  }

  /** Drops every Task made so far. */
  drop(): void {
    this.made.splice(
      0,
      this.made.length,
      ...this.made.map((task) => ({ ...task, state: "dropped" as const })),
    );
  }
}

/** Each version's commands run as `commands` scripts them. */
export class FinalCheckCheckoutsStandIn extends FinalCheckCheckouts {
  readonly opened: { readonly id: string; readonly commit: string }[] = [];
  readonly removed: string[] = [];

  constructor(private readonly commands: ExperimentCheckoutsStandIn) {
    super();
  }

  open({ id }: FinalCheckVersion, commit: string): Promise<void> {
    this.opened.push({ id, commit });
    return Promise.resolve();
  }

  placeOf(): ScoringPlace {
    return this.commands.placeOf();
  }

  remove({ id }: FinalCheckVersion): Promise<void> {
    this.removed.push(id);
    return Promise.resolve();
  }

  sweep(): Promise<void> {
    return Promise.resolve();
  }
}

export class ExperimentFireAlarmStandIn extends ExperimentFireAlarm {
  on = false;
  private asap: (hardStopAt: Date) => void = () => undefined;
  private allClear: () => void = () => undefined;

  isOn(): Promise<boolean> {
    return Promise.resolve(this.on);
  }

  onSoundedAsap(listener: (hardStopAt: Date) => void): void {
    this.asap = listener;
  }

  onAllClear(listener: () => void): void {
    this.allClear = listener;
  }

  soundAsap(hardStopAt = new Date(Date.now() + 60_000)): void {
    this.on = true;
    this.asap(hardStopAt);
  }

  giveAllClear(): void {
    this.on = false;
    this.allClear();
  }
}

/** Room for every Experiment until a test takes it. */
export class ExperimentRoomStandIn extends ExperimentRoom {
  private taker: string | undefined;
  private changed: () => void = () => undefined;

  takenBy(): Promise<string | undefined> {
    return Promise.resolve(this.taker);
  }

  onChange(listener: () => void): void {
    this.changed = listener;
  }

  /** Undefined gives the room back. */
  takeFor(taker: string | undefined): void {
    this.taker = taker;
    this.changed();
  }
}

/** Under every cap until a test passes one; a cap a user let it go on past holds nothing. */
export class ExperimentUsageCapsStandIn extends ExperimentUsageCaps {
  hold: UsageHold | undefined;
  /** The one engine it holds; undefined for every one. */
  heldEngine: string | undefined;
  private changed: () => void = () => undefined;

  holdOn(
    engineId: string,
    _usageCap: unknown,
    { pastCaps }: UsageWeighing,
  ): Promise<UsageHold | undefined> {
    const isUnder = pastCaps || (this.heldEngine ?? engineId) !== engineId;
    return Promise.resolve(isUnder ? undefined : this.hold);
  }

  onChange(listener: () => void): void {
    this.changed = listener;
  }

  holdAll(hold: UsageHold | undefined): void {
    this.hold = hold;
    this.changed();
  }
}

/** Dana, the developer, who edits files, and Rae, the reviewer, who doesn't. */
export class ExperimentPeopleStandIn extends ExperimentPeople {
  /** Whether nobody fills any Role. */
  static nobody = false;

  implementer(): Promise<string | undefined> {
    return Promise.resolve("developer");
  }

  staffingForEach(): StaffingReader {
    return (projectId, chosen) => this.staffing(projectId, chosen);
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
      person: ExperimentPeopleStandIn.nobody || roleKey === null ? undefined : people.get(roleKey),
      engine: engines.find((each) => each.engineId === (engineId ?? WINDOWS_ENGINE.engineId)),
    });
  }
}

/** What an Agent does in one turn; the turn ends as it resolves, with what it gives. */
export type ScriptedTurn = (request: AgentRequest) => Promise<Partial<AgentTurn> | undefined>;

/** Runs no engine: each turn does what `onTurn` says, if anything, until it is interrupted. */
export class ExperimentAgentsStandIn extends ExperimentAgents {
  readonly opened: AgentRequest[] = [];
  readonly sent: string[] = [];
  readonly removedThreads: string[] = [];
  onTurn: ScriptedTurn | undefined;
  lastWords: string | undefined;
  /** How many of the next sessions can't be opened. */
  cannotOpen = 0;
  /** Whether every session is past the Hard limit, and none can be restarted. */
  stuckAtHardLimit = false;

  open(request: AgentRequest): Promise<AgentAtWork> {
    this.opened.push(request);
    if (this.cannotOpen > 0) {
      this.cannotOpen -= 1;
      return Promise.reject(new Error("The engine didn't start."));
    }
    let interrupt: (() => void) | undefined;
    const turn = async (): Promise<AgentTurn> => {
      const interrupted = new Promise<undefined>((resolve) => {
        interrupt = () => resolve(undefined);
      });
      const ended = await Promise.race([
        interrupted,
        ...(this.onTurn ? [this.onTurn(request)] : []),
      ]);
      return { tokens: 0, problem: undefined, usedUpWindow: undefined, ...ended };
    };
    let running = turn();
    return Promise.resolve({
      threadId: request.threadId ?? "11111111-1111-4111-8111-111111111111",
      nextTurn: () => running,
      send: (text) => {
        this.sent.push(text);
        running = turn();
        return running;
      },
      interrupt: () => {
        interrupt?.();
        return Promise.resolve();
      },
      isPastSoftLimit: () => false,
      isPastHardLimit: () => this.stuckAtHardLimit,
      restart: () => {
        if (this.stuckAtHardLimit) return Promise.reject(new Error("The engine didn't start."));
        running = turn();
        return Promise.resolve();
      },
      lastWords: () => Promise.resolve(this.lastWords),
      end: () => Promise.resolve(),
    });
  }

  removeThread(experimentId: string): Promise<void> {
    this.removedThreads.push(experimentId);
    return Promise.resolve();
  }
}
