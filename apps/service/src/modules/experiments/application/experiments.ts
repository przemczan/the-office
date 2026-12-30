import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { readEach } from "../../../platform/database/fan-out.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { ProjectNotFound } from "../../projects/index.js";
import { ExperimentChanged } from "../domain/experiment-events.js";
import { ExperimentNotFound } from "../domain/experiment-not-found.js";
import {
  saveProblems,
  startProblems,
  type ExperimentEngine,
  type ExperimentProblem,
  type ExperimentProject,
  type ExperimentSurroundings,
} from "../domain/experiment-problems.js";
import { refuseProblems } from "../domain/experiment-refused.js";
import {
  changedExperiment,
  changedFields,
  setupOf,
  writtenSetup,
  type Experiment,
  type ExperimentSetup,
  type SetUpBy,
} from "../domain/experiment.js";
import type { Hold } from "../domain/experiment-hold.js";
import { holderOf, startedAmong, type ScoringRun } from "../domain/experiment-start.js";
import type { Try } from "../domain/experiment-try.js";
import { matchesPattern } from "../domain/file-patterns.js";
import { ExperimentFireAlarm } from "../ports/experiment-fire-alarm.js";
import { ExperimentPeople, type StaffingReader } from "../ports/experiment-people.js";
import { ExperimentProjects } from "../ports/experiment-projects.js";
import { ExperimentRepository, type KeptExperiment } from "../ports/experiment-repository.js";
import { ScoringRunRepository } from "../ports/scoring-run-repository.js";
import { TryRepository } from "../ports/try-repository.js";
import { ExperimentLocks } from "./experiment-locks.js";

type ExperimentProgress = Pick<ExperimentRead, "hold" | "startRuns" | "tries">;

/** An Experiment with what its page shows of it now. */
export interface ExperimentRead extends KeptExperiment {
  readonly personName: string | undefined;
  readonly engine: ExperimentEngine | undefined;
  readonly cannotStart: readonly ExperimentProblem[];
  /** What a Held one waits for, its turn and the fire alarm included; null while it isn't Held. */
  readonly hold: Hold | null;
  /** The runs of its start so far, in order. */
  readonly startRuns: readonly ScoringRun[];
  /** As they came. */
  readonly tries: readonly Try[];
}

/**
 * The Experiments' set-ups (spec 2.21) but for their final checks, which are `FinalChecks`';
 * `RunningExperiments` moves them on from Draft and removes them.
 */
@Injectable()
export class Experiments {
  constructor(
    private readonly repository: ExperimentRepository,
    private readonly projects: ExperimentProjects,
    private readonly people: ExperimentPeople,
    private readonly runs: ScoringRunRepository,
    private readonly tries: TryRepository,
    private readonly alarm: ExperimentFireAlarm,
    private readonly clock: Schedule,
    private readonly events: EventBus,
    private readonly locks: ExperimentLocks,
  ) {}

  /** Every Project's, the one changed last first. */
  async list(): Promise<readonly ExperimentRead[]> {
    const every = await this.repository.list();
    const progress = await this.progressOf(every, every);
    const staffing = this.people.staffingForEach();
    const read = await readEach(every, async (kept) => {
      const project = await this.projects.find(kept.experiment.projectId);
      return project ? [await this.readIn(project, kept, progress(kept), staffing)] : [];
    });
    return read.flat();
  }

  /** Throws ExperimentNotFound. */
  async read(id: string): Promise<ExperimentRead> {
    const kept = await this.kept(id);
    const isHeld = kept.experiment.state === "held";
    const progress = await this.progressOf([kept], isHeld ? await this.repository.list() : []);
    return this.readIn(await this.project(kept.experiment.projectId), kept, progress(kept));
  }

  /** The Experiment as it is kept; throws ExperimentNotFound. */
  async find(id: string): Promise<Experiment> {
    return (await this.kept(id)).experiment;
  }

  /** The Role a new one's tries are made by until chosen: whoever holds Implements. */
  async defaultRoleKey(): Promise<string | null> {
    return (await this.people.implementer()) ?? null;
  }

  async add(projectId: string, setup: ExperimentSetup, by: SetUpBy): Promise<ExperimentRead> {
    const written = await this.checkAdd(projectId, setup);
    return this.added(this.draft(projectId, written, by));
  }

  /** The set-up as it would be kept; throws what `add` would refuse it for. */
  async checkAdd(projectId: string, setup: ExperimentSetup): Promise<ExperimentSetup> {
    const written = writtenSetup(setup);
    refuseProblems(saveProblems(written, await this.surroundings(projectId, written)));
    return written;
  }

  change(id: string, changes: Partial<ExperimentSetup>): Promise<ExperimentRead> {
    return this.locks.run(id, async () => {
      const experiment = await this.find(id);
      const changed = await this.changed(experiment, changes);
      if (changed !== experiment) {
        await this.repository.save(changed);
        await this.events.publish(new ExperimentChanged(changed.projectId, id));
      }
      return this.read(id);
    });
  }

  /** Throws what `change` would refuse, saving nothing. */
  async checkChange(id: string, changes: Partial<ExperimentSetup>): Promise<void> {
    await this.changed(await this.find(id), changes);
  }

  /** A new Draft with the set-up of one in any state; its final check comes only when asked. */
  async copy(
    id: string,
    by: SetUpBy,
    { withFinalCheck }: { readonly withFinalCheck: boolean },
  ): Promise<ExperimentRead> {
    const { projectId, ...original } = await this.find(id);
    const setup = { ...setupOf(original), title: `${original.title} (copy)` };
    return this.added(this.draft(projectId, setup, by), withFinalCheck ? id : undefined);
  }

  /** The engine the tries would run on, for the window's Usage cap. */
  async engineFor(
    projectId: string,
    chosen: { readonly roleKey: string | null; readonly engineId: string | null },
  ): Promise<ExperimentEngine | undefined> {
    await this.project(projectId);
    return (await this.people.staffing(projectId, chosen)).engine;
  }

  /** How many files of the base branch each pattern matches now, in their order. */
  async matchingFiles(
    projectId: string,
    patterns: readonly string[],
  ): Promise<{ pattern: string; files: number }[]> {
    await this.project(projectId);
    const paths = await this.projects.baseBranchFiles(projectId);
    return patterns.map((pattern) => ({
      pattern,
      files: paths.filter((path) => matchesPattern(pattern.trim(), path)).length,
    }));
  }

  private draft(projectId: string, setup: ExperimentSetup, setUpBy: SetUpBy): Experiment {
    const now = this.clock.now();
    return {
      ...setup,
      id: randomUUID(),
      projectId,
      state: "draft",
      setUpBy,
      createdAt: now,
      changedAt: now,
    };
  }

  private async added(experiment: Experiment, finalCheckOf?: string): Promise<ExperimentRead> {
    await this.repository.add(experiment, finalCheckOf);
    await this.events.publish(new ExperimentChanged(experiment.projectId, experiment.id));
    return this.read(experiment.id);
  }

  /**
   * Refused only for the fields that change, so a command removed from the Project since doesn't
   * stop another part from being changed.
   */
  private async changed(
    experiment: Experiment,
    changes: Partial<ExperimentSetup>,
  ): Promise<Experiment> {
    const changed = changedExperiment(experiment, changes, this.clock.now());
    const fields = new Set(changedFields(experiment, changed));
    // The budget is one thing in two fields, and its problem shows at the first.
    if (fields.has("tokens")) fields.add("tries");
    const problems = saveProblems(changed, await this.surroundings(changed.projectId, changed));
    refuseProblems(problems.filter(({ field }) => fields.has(field)));
    return changed;
  }

  /** How far each of the Experiments is, told among `every` one there is. */
  private async progressOf(
    kept: readonly KeptExperiment[],
    every: readonly KeptExperiment[],
  ): Promise<(kept: KeptExperiment) => ExperimentProgress> {
    const started = startedAmong(every);
    const alarmIsOn = await this.alarm.isOn();
    const now = this.clock.now();
    const ids = startedAmong(kept).map(({ experiment }) => experiment.id);
    const [runs, tries] = await Promise.all([this.runs.of(ids), this.tries.ofEach(ids)]);
    return (each) => ({
      hold: holderOf(each, started, { alarmIsOn, now }),
      startRuns: runs.get(each.experiment.id) ?? [],
      tries: tries.get(each.experiment.id) ?? [],
    });
  }

  private async readIn(
    project: ExperimentProject,
    kept: KeptExperiment,
    progress: ExperimentProgress,
    staffingOf: StaffingReader = (projectId, setup) => this.people.staffing(projectId, setup),
  ): Promise<ExperimentRead> {
    const { experiment } = kept;
    const staffing = await staffingOf(project.id, experiment);
    return {
      ...kept,
      ...progress,
      personName: staffing.person?.name,
      engine: staffing.engine,
      cannotStart: startProblems(experiment, { project, staffing }),
    };
  }

  private async surroundings(
    projectId: string,
    setup: ExperimentSetup,
  ): Promise<ExperimentSurroundings> {
    return {
      project: await this.project(projectId),
      staffing: await this.people.staffing(projectId, setup),
    };
  }

  private async kept(id: string): Promise<KeptExperiment> {
    const kept = await this.repository.find(id);
    if (!kept) throw new ExperimentNotFound(id);
    return kept;
  }

  private async project(projectId: string): Promise<ExperimentProject> {
    const project = await this.projects.find(projectId);
    if (!project) throw new ProjectNotFound(projectId);
    return project;
  }
}
