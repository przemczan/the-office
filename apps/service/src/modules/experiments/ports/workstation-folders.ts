/** The workstation's folders a data folder is judged by. */
export abstract class WorkstationFolders {
  /** The folder through its symbolic links; undefined when there is no such folder. */
  abstract resolved(folder: string): Promise<string | undefined>;
}
