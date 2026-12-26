import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { readEach } from "../../../platform/database/fan-out.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule as OfficeClock } from "../../../platform/schedule/schedule.js";
import { ProjectNotFound, type SettingChangedBy } from "../../projects/index.js";
import { RoutineChanged } from "../domain/routine-events.js";
import { RoutineNotFound } from "../domain/routine-not-found.js";
import {
  whyItCannotRun,
  whyNotSwitchedOn,
  type RoutineEngine,
  type RoutineProblem,
  type RoutineProject,
  type RoutineSurroundings,
} from "../domain/routine-problems.js";
import { RoutineRefused } from "../domain/routine-refused.js";
import {
  changedRoutine,
  confirmedRoutine,
  NEW_ROUTINE_FIELDS,
  newRoutine,
  switchedOff,
  switchedOn,
  type Routine,
  type RoutineFields,
  type RoutineUser,
} from "../domain/routine.js";
import { nextDueTimes, scheduleProblems, type Schedule } from "../domain/schedule.js";
import { RoutinePipelines } from "../ports/routine-pipelines.js";
import { RoutineProjects } from "../ports/routine-projects.js";
import { RoutineRepository } from "../ports/routine-repository.js";
import { RoutineLocks } from "./routine-locks.js";
import { RoutineRunReader, type LatestRuns } from "./routine-run-reader.js";

/** How many due times a Routine and its editor show. */
const DUE_TIMES_SHOWN = 3;

/** What an add gives: a title, and any field that isn't to start at its default. */
export type NewRoutineFields = Partial<RoutineFields> & Pick<RoutineFields, "title">;

/** Who asks for a change; an Agent's leaves the Routine Not confirmed, a Proposal's too. */
export interface RoutineChangeAsker {
  readonly by: SettingChangedBy;
  readonly byAgent: boolean;
}

/** A Routine with what its page shows of it now. */
export interface RoutineRead {
  readonly routine: Routine;
  /** Undefined when its Project can't choose its Pipeline any more. */
  readonly pipelineName: string | undefined;
  readonly engines: readonly RoutineEngine[];
  /** None while it is Off. */
  readonly nextDue: readonly Date[];
  readonly switchOnProblems: readonly RoutineProblem[];
  readonly cannotRun: readonly RoutineProblem[];
  readonly runs: LatestRuns;
}

/**
 * A Project's Routines (spec 2.20): what the user and Agents set up. A Project's changes run one at
 * a time, so two can't take one title. Its runs are `RoutineRuns`'.
 */
@Injectable()
export class Routines {
  constructor(
    private readonly repository: RoutineRepository,
    private readonly projects: RoutineProjects,
    private readonly pipelines: RoutinePipelines,
    private readonly clock: OfficeClock,
    private readonly events: EventBus,
    private readonly changes: RoutineLocks,
    private readonly runs: RoutineRunReader,
  ) {}

  /** The Project's, by title; throws ProjectNotFound. */
  async listOf(projectId: string): Promise<readonly RoutineRead[]> {
    const project = await this.project(projectId);
    return readEach(await this.repository.listOf(projectId), (routine) =>
      this.readIn(project, routine),
    );
  }

  /** Throws RoutineNotFound. */
  async read(id: string): Promise<RoutineRead> {
    const routine = await this.find(id);
    return this.readIn(await this.project(routine.projectId), routine);
  }

  /** The Routine as it is kept, without what its page reads live; throws RoutineNotFound. */
  async find(id: string): Promise<Routine> {
    const routine = await this.repository.find(id);
    if (!routine) throw new RoutineNotFound(id);
    return routine;
  }

  /** The Project's as they are kept, by title; none for an unknown Project. */
  keptOf(projectId: string): Promise<readonly Routine[]> {
    return this.repository.listOf(projectId);
  }

  /** The Routines of every Project that name the Pipeline, On or Off. */
  namingPipeline(pipelineId: string): Promise<readonly Routine[]> {
    return this.repository.namingPipeline(pipelineId);
  }

  /** Every Project's that are On. */
  on(): Promise<readonly Routine[]> {
    return this.repository.listOn();
  }

  /** Why a run of the Routine would fail to start now; empty when nothing here refuses it. */
  async whyItCannotRun(routine: Routine): Promise<readonly RoutineProblem[]> {
    return whyItCannotRun(await this.surroundings(routine));
  }

  /** The engines the Pipeline's Stages would run on in the Project, for the editor's Usage cap. */
  async enginesOf(projectId: string, pipelineId: string): Promise<readonly RoutineEngine[]> {
    await this.project(projectId);
    return (await this.pipelines.read(projectId, pipelineId))?.staffing.engines ?? [];
  }

  /**
   * The next due times of a schedule being chosen; one that `routineId`'s Routine has already
   * counts from its last save.
   */
  async dueTimes(schedule: Schedule, routineId?: string): Promise<readonly Date[]> {
    const problems = scheduleProblems(schedule);
    if (problems.length > 0) throw new RoutineRefused(problems);
    const now = this.clock.now();
    const routine = routineId === undefined ? undefined : await this.find(routineId);
    const savedAt = routine
      ? changedRoutine(routine, { schedule }, { byAgent: false, now }).scheduleSavedAt
      : now;
    return nextDueTimes(schedule, savedAt, now, DUE_TIMES_SHOWN);
  }

  add(
    projectId: string,
    given: NewRoutineFields,
    { by }: RoutineChangeAsker,
  ): Promise<RoutineRead> {
    return this.changes.run(projectId, async () => {
      const routine = await this.added(projectId, given);
      await this.repository.add(routine, { by, summary: `added the Routine ${routine.title}` });
      return this.announced(routine);
    });
  }

  change(
    id: string,
    changes: Partial<RoutineFields>,
    { by, byAgent }: RoutineChangeAsker,
  ): Promise<RoutineRead> {
    return this.changeOne(id, async (routine) => {
      const changed = await this.changed(routine, changes, byAgent);
      return { changed, by, summary: `changed the Routine ${changed.title}` };
    });
  }

  /**
   * The user's own click (spec 2.20, "Confirming"), with the Routine switched on in the same change
   * when asked; refused whole when it can't be.
   */
  confirm(
    id: string,
    user: RoutineUser,
    readPartsSavedAt: Date,
    { switchOn }: { readonly switchOn: boolean },
  ): Promise<RoutineRead> {
    return this.changeOne(id, async (routine) => {
      const now = this.clock.now();
      const confirmed = confirmedRoutine(routine, { by: user, at: now }, readPartsSavedAt);
      return {
        changed: switchOn ? await this.switchedOn(confirmed) : confirmed,
        by: { kind: "user", user },
        summary: `confirmed the Routine ${routine.title}${switchOn ? " and switched it On" : ""}`,
      };
    });
  }

  switch(id: string, on: boolean, { by }: RoutineChangeAsker): Promise<RoutineRead> {
    return this.changeOne(id, async (routine) => ({
      changed: on ? await this.switchedOn(routine) : switchedOff(routine),
      by,
      summary: `switched the Routine ${routine.title} ${on ? "On" : "Off"}`,
    }));
  }

  async remove(id: string, { by }: RoutineChangeAsker): Promise<void> {
    const { projectId } = await this.find(id);
    await this.changes.run(projectId, async () => {
      const routine = await this.find(id);
      await this.repository.remove(routine, {
        by,
        summary: `removed the Routine ${routine.title}`,
      });
      await this.events.publish(new RoutineChanged(projectId, id));
    });
  }

  /** Throws what `add` would refuse the fields for, saving nothing. */
  async checkAdd(projectId: string, given: NewRoutineFields): Promise<void> {
    await this.added(projectId, given);
  }

  /** Throws what `change` would refuse an Agent's changes for, saving nothing. */
  async checkChange(id: string, changes: Partial<RoutineFields>): Promise<void> {
    await this.changed(await this.find(id), changes, true);
  }

  /** Throws what `switch` would refuse, saving nothing. */
  async checkSwitch(id: string, on: boolean): Promise<void> {
    const routine = await this.find(id);
    if (on) await this.switchedOn(routine);
  }

  /** Reads and saves the Routine under its Project's lock; nothing is kept when nothing changed. */
  private async changeOne(
    id: string,
    make: (
      routine: Routine,
    ) => Promise<{ changed: Routine; by: SettingChangedBy; summary: string }>,
  ): Promise<RoutineRead> {
    const { projectId } = await this.find(id);
    return this.changes.run(projectId, async () => {
      const routine = await this.find(id);
      const { changed, by, summary } = await make(routine);
      if (changed === routine) return this.read(id);
      await this.repository.save(changed, { by, summary });
      return this.announced(changed);
    });
  }

  private async added(projectId: string, given: NewRoutineFields): Promise<Routine> {
    await this.project(projectId);
    const kind = given.kind ?? NEW_ROUTINE_FIELDS.kind;
    const pipelineId =
      given.pipelineId ?? (await this.projects.defaultPipelineFor(projectId, kind)) ?? "";
    const fields = { ...NEW_ROUTINE_FIELDS, ...given, pipelineId };
    const routine = newRoutine(randomUUID(), projectId, fields, this.clock.now());
    await this.refuseTakenTitle(routine);
    await this.refuseUnknownPipeline(routine);
    return routine;
  }

  private async changed(
    routine: Routine,
    changes: Partial<RoutineFields>,
    byAgent: boolean,
  ): Promise<Routine> {
    const changed = changedRoutine(routine, changes, { byAgent, now: this.clock.now() });
    if (changed.title !== routine.title) await this.refuseTakenTitle(changed);
    if (changed.pipelineId !== routine.pipelineId) await this.refuseUnknownPipeline(changed);
    return changed;
  }

  private async switchedOn(routine: Routine): Promise<Routine> {
    if (routine.onSince) return routine;
    const problems = whyNotSwitchedOn(routine, await this.surroundings(routine));
    if (problems.length > 0) throw new RoutineRefused(problems.map(({ reason }) => reason));
    return switchedOn(routine, this.clock.now());
  }

  private async refuseTakenTitle({ id, projectId, title }: Routine): Promise<void> {
    const others = await this.repository.listOf(projectId);
    const taken = others.some(
      (other) => other.id !== id && other.title.toLowerCase() === title.toLowerCase(),
    );
    if (taken) {
      throw new RoutineRefused([
        `The Project has a Routine "${title}" already: give another title.`,
      ]);
    }
  }

  private async refuseUnknownPipeline({ projectId, pipelineId }: Routine): Promise<void> {
    if (await this.pipelines.read(projectId, pipelineId)) return;
    throw new RoutineRefused([
      `The Project can't choose a Pipeline "${pipelineId}": choose another.`,
    ]);
  }

  private async announced(routine: Routine): Promise<RoutineRead> {
    await this.events.publish(new RoutineChanged(routine.projectId, routine.id));
    return this.readIn(await this.project(routine.projectId), routine);
  }

  private async readIn(project: RoutineProject, routine: Routine): Promise<RoutineRead> {
    const [surroundings, runs] = await Promise.all([
      this.surroundings(routine, project),
      this.runs.latestOf(routine.id),
    ]);
    const { schedule, scheduleSavedAt, onSince } = routine;
    return {
      routine,
      pipelineName: surroundings.pipeline?.name,
      engines: surroundings.staffing.engines,
      nextDue: onSince
        ? nextDueTimes(schedule, scheduleSavedAt, this.clock.now(), DUE_TIMES_SHOWN)
        : [],
      switchOnProblems: whyNotSwitchedOn(routine, surroundings),
      cannotRun: whyItCannotRun(surroundings),
      runs,
    };
  }

  private async surroundings(
    { projectId, pipelineId }: Routine,
    known?: RoutineProject,
  ): Promise<RoutineSurroundings> {
    const project = known ?? (await this.project(projectId));
    const read = await this.pipelines.read(projectId, pipelineId);
    return {
      project,
      pipeline: read?.pipeline,
      staffing: read?.staffing ?? { engines: [], vacantRoles: [], unheldDuties: [] },
    };
  }

  private async project(projectId: string): Promise<RoutineProject> {
    const project = await this.projects.find(projectId);
    if (!project) throw new ProjectNotFound(projectId);
    return project;
  }
}
