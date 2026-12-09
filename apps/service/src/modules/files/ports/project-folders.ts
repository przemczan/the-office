/**
 * The Projects' folders, which no local-disk Files space's folder may be inside or hold (spec §2.17,
 * "Local disk"). A port rather than the Projects module, which never imports Files either: the
 * composition root binds it to Projects' `ProjectService`.
 */
export abstract class ProjectFolders {
  abstract list(): Promise<readonly { readonly name: string; readonly path: string }[]>;
}
