export type RepositoryNotReadWhy =
  /** The remote is no repository on GitHub. */
  | "not-on-github"
  | "not-signed-in"
  /** The sign-in doesn't see the repository, or lacks a permission there. */
  | "not-permitted"
  /** The repository is read, but not what was asked of it, such as an unknown branch. */
  | "not-there"
  /** GitHub's limit on requests, or The Office's own share of it. */
  | "request-limit"
  | "too-large"
  | "bad-path"
  | "no-answer";

/**
 * Why nothing was read of a repository, in words for the user. They never quote the remote's URL,
 * which may hold a sign-in, nor GitHub's answer.
 */
export class RepositoryNotRead extends Error {
  constructor(
    readonly why: RepositoryNotReadWhy,
    message: string,
  ) {
    super(message);
    this.name = "RepositoryNotRead";
  }
}
