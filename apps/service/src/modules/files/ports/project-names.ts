/**
 * The Projects' names, for the Project spaces a Files space lists, and whether a Project whose space
 * is set exists (spec §5.3, "Files is reached through ports of the reader's own"). A port rather than
 * the Projects module, which never imports Files either: the composition root binds it to Projects'
 * `ProjectService`.
 */
export abstract class ProjectNames {
  /** The Projects of these ids that The Office knows, with their names now. */
  abstract namesOf(
    ids: readonly string[],
  ): Promise<readonly { readonly projectId: string; readonly name: string }[]>;
}
