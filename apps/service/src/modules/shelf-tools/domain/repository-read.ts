/** How many reads of repositories a tool has an hour, and how long an answer stands (spec §2.19.1). */
export const REPOSITORY_READS_AN_HOUR = 300;
export const REPOSITORY_ANSWER_KEPT_MS = 60_000;

type ListedState = "open" | "closed" | "all";

interface OfProject<Call extends string> {
  readonly call: Call;
  /** The Project's id: a tool never names a repository's address. */
  readonly project: string;
}

interface PageOf<Call extends string> extends OfProject<Call> {
  /** Counted from 1. */
  readonly page: number;
}

/** What a tool reads of a Project's repository on GitHub (spec §2.19.1, "Repository"). */
export type RepositoryRead =
  | PageOf<"repository.releases">
  | PageOf<"repository.tags">
  | (PageOf<"repository.commits"> & {
      readonly ref?: string | undefined;
      readonly path?: string | undefined;
    })
  | (PageOf<"repository.pull-requests"> & { readonly state: ListedState })
  | (PageOf<"repository.issues"> & { readonly state: ListedState })
  | (PageOf<"repository.ci-runs"> & { readonly branch?: string | undefined })
  | (OfProject<"repository.files"> & {
      readonly folder: string;
      readonly ref?: string | undefined;
    })
  | (OfProject<"repository.file"> & { readonly path: string; readonly ref?: string | undefined });

/** What was read, with the repository's `owner/name`, which is for the record alone. */
export interface RepositoryAnswer {
  readonly repository: string;
  readonly content: object;
}

export function isRepositoryRead(call: { readonly call: string }): call is RepositoryRead {
  return call.call.startsWith("repository.");
}
