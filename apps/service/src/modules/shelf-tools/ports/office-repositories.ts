import type { RepositoryRead } from "../domain/repository-read.js";

/** The Projects' repositories on GitHub, read with The Office's own sign-in, which stays behind this port. */
export abstract class OfficeRepositories {
  /** `owner/name`; undefined for a remote that isn't on GitHub. */
  abstract nameOf(repositoryUrl: string): string | undefined;

  /**
   * What was asked for by the contract's names, a list with `nextPage`, null on its last, and a
   * file's bytes as they are; `ToolCallRefused` with why when it can't be read.
   */
  abstract read(repositoryUrl: string, asked: RepositoryRead): Promise<object>;
}
