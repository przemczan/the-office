/** The Projects the Installed apps are of. */
export abstract class InstalledAppProjects {
  /** Undefined when there is no such Project. */
  abstract nameOf(projectId: string): Promise<string | undefined>;

  /** Hides the values of the Project's Secret variables, as they are now. */
  abstract maskOf(projectId: string): Promise<(output: string) => string>;

  /** The same for an output still coming: leaves out an end that may be the start of a value. */
  abstract maskSoFarOf(projectId: string): Promise<(output: string) => string>;
}
