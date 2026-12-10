/** A Thread's work: its Task or its Initiative (spec §2.17, "The work's places"). */
export interface WorkOfThread {
  readonly kind: "task" | "initiative";
  readonly id: string;
}

/** A file or folder a user linked to the work, which counts as one of the work's places. */
export interface LinkedEntry {
  readonly filesSpaceId: string;
  readonly entryId: string;
}

/**
 * What the work's places are made of: the Projects whose Project spaces count, and the files and
 * folders users linked to the work. Files resolves the Projects to their Project spaces itself.
 */
export interface WorkPlacesOfWork {
  readonly work: WorkOfThread;
  /** The Task's Project, or every Project its Initiative spans; an Initiative's Projects alike. */
  readonly projectIds: readonly string[];
  /** The user's Files space links on the Task or its Initiative; an Agent's never count. */
  readonly linkedEntries: readonly LinkedEntry[];
}

/**
 * The work's places of an engine session's Thread (spec §5.3, "Files is reached through ports of
 * the reader's own"). Work keeps Tasks, Initiatives and their links; the composition root binds it.
 */
export abstract class WorkPlaces {
  /** The session's Thread's work and its places; undefined for a chat or a Thread on no work. */
  abstract ofSession(sessionId: string): Promise<WorkPlacesOfWork | undefined>;

  /** The places of a Task's or an Initiative's work, as its Brief names them. */
  abstract ofWork(work: WorkOfThread): Promise<WorkPlacesOfWork>;
}
