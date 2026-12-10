/** A Thread's work, as the Brief's Files spaces part reads it: its Task or its Initiative. */
export interface BriefWork {
  readonly kind: "task" | "initiative";
  readonly id: string;
}

/** A Files space as the Brief names it. */
export interface BriefFilesSpace {
  readonly name: string;
  /** Whether its storage can't be reached now (spec §2.17, "Connection check"). */
  readonly unreachable: boolean;
}

/** One of the work's places, by its Files space's name and its path from that space's root. */
export interface BriefWorkPlace {
  readonly filesSpaceName: string;
  readonly path: string;
}

/** What the Brief's Files spaces part names: every Files space, and the work's places. */
export interface BriefFilesSpaces {
  readonly filesSpaces: readonly BriefFilesSpace[];
  /** None for a chat, and for work whose Projects have no Project space and nothing linked. */
  readonly workPlaces: readonly BriefWorkPlace[];
}

/** What gives the Brief its Files spaces part; Files, through the composition root. */
export interface BriefFilesSpaceSource {
  /** The Files spaces, and `work`'s places; undefined `work` for a Thread on no work. */
  forWork(work: BriefWork | undefined): Promise<BriefFilesSpaces>;
}
