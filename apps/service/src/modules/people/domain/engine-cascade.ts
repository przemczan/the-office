import type { Effort, EngineId, EngineKind, EngineModel } from "../../engine/index.js";
import type { PersonEngineSettings } from "./role-card.js";

/** The levels of the engine cascade, least specific first (spec §5.4.5): where a session runs. */
export const ENGINE_CASCADE_LEVELS = ["office", "project", "person", "initiative", "task"] as const;
export type EngineCascadeLevel = (typeof ENGINE_CASCADE_LEVELS)[number];

/**
 * The levels of the model and effort cascade, least specific first (spec §5.4.5): how the person
 * works on the engine the session landed on.
 */
export const WORK_CASCADE_LEVELS = [
  "engine",
  "person",
  "projectPerson",
  "projectForce",
  "stage",
  "taskPerson",
] as const;
export type WorkCascadeLevel = (typeof WORK_CASCADE_LEVELS)[number];

/** The engine a person runs on in a place, the level that gave it, and the stand-ins there. */
export interface EngineInPlace {
  readonly engineId: EngineId;
  readonly level: EngineCascadeLevel;
  readonly standIns: StandInsApplying;
}

/**
 * The Stand-in Engine list that applies in a place (spec §5.4.6), and whose it is: the Project's
 * own while it uses it, else the Office's; none under an engine override, which never gives way.
 */
export interface StandInsApplying {
  readonly from: "office" | "project" | "none";
  readonly engineIds: readonly EngineId[];
}

/** A Project's own Stand-in Engine list; kept while `useOwnList` is off, unused. */
export interface ProjectStandIns {
  readonly useOwnList: boolean;
  readonly engineIds: readonly EngineId[];
}

export const NO_STAND_INS: StandInsApplying = { from: "none", engineIds: [] };

/**
 * The one answer to which Stand-in Engine list applies in a place: none under an engine override
 * (spec §5.4.6, "A forced engine has no stand-ins"), else the Project's own while it uses it, else
 * the Office's, as outside any Project.
 */
export function standInsApplying(
  officeStandIns: readonly EngineId[],
  project: Pick<ProjectCascadeLevels, "standIns"> | undefined,
  work?: WorkCascadeLevels,
): StandInsApplying {
  if (isOverridden(work)) return NO_STAND_INS;
  return project?.standIns.useOwnList
    ? { from: "project", engineIds: project.standIns.engineIds }
    : { from: "office", engineIds: officeStandIns };
}

/**
 * The engine a session of a Role runs on, with its level, and the model and effort its person works
 * with there, each with its level. `effort` null leaves it to the runtime. `gaveWay` names the model
 * a level set that the engine doesn't offer, which gave way to the engine's default.
 */
export interface EngineInCascade extends EngineModel {
  readonly level: EngineCascadeLevel;
  readonly engineType: EngineKind;
  readonly effort: Effort | null;
  readonly modelLevel: WorkCascadeLevel;
  readonly effortLevel: WorkCascadeLevel;
  readonly gaveWay?: string;
  readonly standIns: StandInsApplying;
}

/** A Project default: an engine type and one of its accounts. */
export interface ProjectDefaultEngine {
  readonly engineType: EngineKind;
  readonly engineId: EngineId;
}

/** A model and an effort, each null for "Engine's default" or the level below. */
export interface ModelAndEffort {
  readonly model: string | null;
  readonly effort: Effort | null;
}

/**
 * A Project's levels of both cascades, which the Projects module keeps (its `ProjectEngine`): the
 * Project default, the force for everyone on the default's engine type, and its setting for each
 * person per engine type.
 */
export interface ProjectCascadeLevels {
  /** Null is "Office's default". */
  readonly default: ProjectDefaultEngine | null;
  /** Null is off; on only while `default` names an engine type. */
  readonly force: ModelAndEffort | null;
  readonly people: readonly {
    readonly roleKey: string;
    readonly engineSettings: PersonEngineSettings;
  }[];
  readonly standIns: ProjectStandIns;
}

/**
 * The levels with the Project default where `move` puts it; the force goes with a default moved to
 * none, as it is on only while the default names an engine type. The Project's own Stand-in Engine
 * list, kept whether used or not, goes through `moveStandIns` when given (an engine's removal,
 * Engine's `standInListWithout`). The settings for people name engine types, so they stay.
 */
export function movedProjectLevels(
  levels: ProjectCascadeLevels,
  move: (reference: ProjectDefaultEngine) => ProjectDefaultEngine | null,
  moveStandIns?: (standIns: readonly EngineId[]) => readonly EngineId[],
): ProjectCascadeLevels {
  const moved = levels.default && move(levels.default);
  return {
    ...levels,
    default: moved,
    force: moved === null ? null : levels.force,
    ...(moveStandIns && {
      standIns: { ...levels.standIns, engineIds: moveStandIns(levels.standIns.engineIds) },
    }),
  };
}

/**
 * The engine overrides a Task or an Initiative sets, which the Work module keeps: a Task's, and the
 * one of the Initiative it is in (or the Initiative's own, for its Threads). They win over the
 * Project default and the Office default, and the Task's over its Initiative's; and the Task's
 * setting for each person, per engine type, the most specific level of the model and effort cascade
 * (spec §5.4.5).
 */
export interface WorkCascadeLevels {
  readonly taskEngineOverride: EngineId | null;
  readonly initiativeEngineOverride: EngineId | null;
  /** Each person's model and effort the Task sets; a person left out has none. */
  readonly taskPeople?: ReadonlyMap<string, PersonEngineSettings>;
}

export const NO_WORK_LEVELS: WorkCascadeLevels = {
  taskEngineOverride: null,
  initiativeEngineOverride: null,
};

/** Whether an engine override applies, so the place uses no Stand-in Engine. */
export function isOverridden(work: WorkCascadeLevels | undefined): boolean {
  return (work?.taskEngineOverride ?? work?.initiativeEngineOverride ?? null) !== null;
}

/** What the engine cascade weighs in a place: in no Project, only the Office level. */
export interface EngineCascadeLevels {
  /** None only while no engine is listed. */
  readonly officeDefault: EngineModel | null;
  /** The Office's Stand-in Engine list, which applies unless the Project uses its own. */
  readonly officeStandIns: readonly EngineId[];
  readonly project?: ProjectCascadeLevels;
  /** A session about a Task or an Initiative. */
  readonly work?: WorkCascadeLevels;
}

/**
 * Where a session of one person runs in a place: the most specific level set wins, a Task's engine
 * override over its Initiative's over the person's engine (`personEngine`, null for "the place's
 * engine") over the Project default over the Office default; none when no level is, which happens
 * only while no engine is listed, as the Office default is set whenever one is.
 */
export function engineInCascade(
  { officeDefault, officeStandIns, project, work }: EngineCascadeLevels,
  personEngine: EngineId | null,
): EngineInPlace | null {
  const standIns = standInsApplying(officeStandIns, project, work);
  const at = (level: EngineCascadeLevel, engineId: EngineId) => ({ engineId, level, standIns });
  if (work?.taskEngineOverride) return at("task", work.taskEngineOverride);
  if (work?.initiativeEngineOverride) return at("initiative", work.initiativeEngineOverride);
  if (personEngine) return at("person", personEngine);
  if (project?.default) return at("project", project.default.engineId);
  return officeDefault && at("office", officeDefault.engineId);
}

/** The engine a session landed on, as the model and effort cascade reads it. */
export interface LandedEngine {
  readonly id: EngineId;
  readonly kind: EngineKind;
  readonly defaultModel: string;
  readonly defaultEffort: Effort | null;
  readonly models: readonly string[];
  readonly efforts: readonly Effort[];
}

/** What the model and effort cascade weighs for one Role on the engine its session landed on. */
export interface WorkInCascadeLevels {
  readonly roleKey: string;
  readonly engine: LandedEngine;
  readonly inPlace: EngineInPlace;
  readonly person: PersonEngineSettings;
  readonly project?: ProjectCascadeLevels;
  /** The Task's levels, for a session about a Task: its setting for the person is the most specific. */
  readonly work?: WorkCascadeLevels;
  /** The Stage's own effort, for a Stage run that sets one. */
  readonly stageEffort?: Effort | null;
}

/** A level's value, or "the engine's default" at that level, which a forced unset field is. */
type LevelValue<Value> = Value | null | undefined | typeof ENGINE_DEFAULT;
const ENGINE_DEFAULT = Symbol("engine's default");

/**
 * The model and the effort the person works with on the engine they landed on, each from the most
 * specific level that sets it, apart, least specific first: the engine's default, the person's
 * setting for the type, the Project's setting for the person on the type, the Project's force on
 * its default's engine type only (a field it leaves unset is the engine's default), and the
 * Stage's effort, and the Task's setting for the person on the type. A model the engine doesn't
 * offer gives way to its default, and an effort the type doesn't take to the level below.
 */
export function workInCascade({
  roleKey,
  engine,
  inPlace,
  person,
  project,
  work,
  stageEffort,
}: WorkInCascadeLevels): EngineInCascade {
  const own = person[engine.kind];
  const taskPerson = work?.taskPeople?.get(roleKey)?.[engine.kind];
  const projectPerson = project?.people.find((each) => each.roleKey === roleKey)?.engineSettings[
    engine.kind
  ];
  const force =
    project?.force && project.default?.engineType === engine.kind ? project.force : undefined;
  const [modelLevel, model] = mostSpecific<string>(
    [
      ["taskPerson", taskPerson?.model],
      ["projectForce", force && (force.model ?? ENGINE_DEFAULT)],
      ["projectPerson", projectPerson?.model],
      ["person", own?.model],
    ],
    () => true,
    engine.defaultModel,
  ) ?? ["engine", engine.defaultModel];
  const givesWay = !engine.models.includes(model);
  const [effortLevel, effort] = mostSpecific<Effort | null>(
    [
      ["taskPerson", taskPerson?.effort],
      ["stage", stageEffort],
      ["projectForce", force && (force.effort ?? ENGINE_DEFAULT)],
      ["projectPerson", projectPerson?.effort],
      ["person", own?.effort],
    ],
    (each) => each !== null && engine.efforts.includes(each),
    engine.defaultEffort,
  ) ?? ["engine", engine.defaultEffort];
  return {
    engineId: engine.id,
    level: inPlace.level,
    engineType: engine.kind,
    model: givesWay ? engine.defaultModel : model,
    modelLevel: givesWay ? "engine" : modelLevel,
    effort,
    effortLevel,
    ...(givesWay && { gaveWay: model }),
    standIns: inPlace.standIns,
  };
}

/**
 * The first level, most specific first, that sets a value `accepts` takes, or that sets the
 * engine's default, which is `engineDefault` and always taken.
 */
function mostSpecific<Value>(
  levels: readonly (readonly [WorkCascadeLevel, LevelValue<Value>])[],
  accepts: (value: Value) => boolean,
  engineDefault: Value,
): readonly [WorkCascadeLevel, Value] | undefined {
  for (const [level, value] of levels) {
    if (value === ENGINE_DEFAULT) return [level, engineDefault];
    if (value !== null && value !== undefined && accepts(value)) return [level, value];
  }
  return undefined;
}

/** A Project's levels of the cascade, with its id and name. */
export interface ProjectWithCascadeLevels extends ProjectCascadeLevels {
  readonly projectId: string;
  readonly projectName: string;
}

/** What a Role's session runs on in a place, as the Role card names it: with the engine's name. */
export interface NamedEngineInCascade extends EngineInCascade {
  readonly engineName: string;
}

/** What a Role runs on outside any Project, and in each Project where something else applies. */
export interface RoleEngineCascade {
  /** None while no engine is listed. */
  readonly outsideProjects: NamedEngineInCascade | null;
  /** In the order given, only the Projects whose engine, model or effort differs. */
  readonly elsewhereInProjects: readonly (NamedEngineInCascade & { readonly projectId: string })[];
}

/**
 * What the Role card says of both cascades (spec §2.2), from what the Role works with outside any
 * Project and in each Project; a Project where nothing runs is left out.
 */
export function roleEngineCascade(
  outsideProjects: NamedEngineInCascade | null,
  inProjects: readonly {
    readonly projectId: string;
    readonly applying: NamedEngineInCascade | null;
  }[],
): RoleEngineCascade {
  return {
    outsideProjects,
    elsewhereInProjects: inProjects.flatMap(({ projectId, applying }) =>
      applying === null || sameWork(applying, outsideProjects) ? [] : [{ projectId, ...applying }],
    ),
  };
}

function sameWork(one: EngineInCascade, other: EngineInCascade | null): boolean {
  return (
    one.engineId === other?.engineId && one.model === other.model && one.effort === other.effort
  );
}
