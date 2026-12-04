import type { EngineAtPlace, EngineInCascade } from "../../people/index.js";

/** The Project and the Task a session is about. */
export interface TaskSessionPlace {
  readonly projectId: string;
  readonly taskId: string;
}

/**
 * The engine cascade (spec §5.4.5), which People resolves; the composition root binds it to
 * People's `EngineCascade`.
 */
export abstract class RoleEngineCascade {
  /**
   * The engine the Role's person runs on about the Task, with the level that gave it and the
   * Stand-in Engine list that applies to them; none while no engine is listed. For a Role someone
   * fills.
   */
  abstract engineFor(roleKey: string, place: TaskSessionPlace): Promise<EngineAtPlace | null>;

  /**
   * The engine of the people who name none about the Task, with the level that gave it; none while
   * no engine is listed. For display only: a session runs on `engineFor` its Role.
   */
  abstract engineOfPeopleNamingNone(place: TaskSessionPlace): Promise<EngineAtPlace | null>;

  /**
   * The engine override that applies to the Task, its own or else its Initiative's, which
   * everything about the Task runs on whoever the person; none when neither is set.
   */
  abstract overrideAt(place: Pick<TaskSessionPlace, "taskId">): Promise<string | null>;

  /**
   * The engine a session of the Role runs on about the Task, with the level that gave it, and the
   * model and effort its person works with there, each with its level; none while no engine is
   * listed. For a Role someone fills.
   */
  abstract applying(roleKey: string, place: TaskSessionPlace): Promise<EngineInCascade | null>;
}
