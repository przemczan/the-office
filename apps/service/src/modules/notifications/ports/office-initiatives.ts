import type { InitiativeTaskCount, OfficeInitiative } from "../domain/now.js";

/** The Initiatives, which Work keeps; the composition root binds it. */
export abstract class OfficeInitiatives {
  /** Every Initiative, archived ones too. */
  abstract list(): Promise<readonly OfficeInitiative[]>;
  /**
   * How many Tasks each Initiative has in each state in each Project, by the Initiative's id, each
   * count in the order its first Task was added.
   */
  abstract taskCountsByInitiative(): Promise<ReadonlyMap<string, readonly InitiativeTaskCount[]>>;
}
