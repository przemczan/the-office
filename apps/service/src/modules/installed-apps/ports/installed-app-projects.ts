/** The Projects the Installed apps are of. */
export abstract class InstalledAppProjects {
  /** Undefined when there is no such Project. */
  abstract nameOf(projectId: string): Promise<string | undefined>;

  /** Hides the values of the Project's Secret variables, as they are now. */
  abstract maskOf(projectId: string): Promise<(output: string) => string>;
}
