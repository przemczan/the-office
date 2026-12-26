import type { Try } from "../domain/experiment-try.js";

/** Every Experiment's tries, in their order. */
export abstract class TryRepository {
  abstract of(experimentId: string): Promise<readonly Try[]>;
  /** By Experiment; none for one with no try. */
  abstract ofEach(experimentIds: readonly string[]): Promise<ReadonlyMap<string, readonly Try[]>>;
  abstract add(experimentId: string, made: Try): Promise<void>;
  /** Writes only the fields given. */
  abstract save(
    experimentId: string,
    number: number,
    changes: Partial<Omit<Try, "number">>,
  ): Promise<void>;
  abstract remove(experimentId: string, number: number): Promise<void>;
}
