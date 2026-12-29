/** The Projects The Office has now, which Projects keeps, by their ids. */
export abstract class KnownProjects {
  abstract ids(): Promise<readonly string[]>;
}
