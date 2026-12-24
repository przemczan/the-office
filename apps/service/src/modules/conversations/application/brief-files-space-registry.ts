import { Injectable } from "@nestjs/common";
import type { BriefFilesSpaceSource, BriefFilesSpaces } from "../ports/brief-files-spaces.js";
import type { BriefWork } from "../ports/brief-work.js";

/**
 * The Brief's Files spaces part, given by Files as The Office starts through the composition root:
 * Files reads Threads' sessions through Conversations, so Conversations can't ask it directly (the
 * module template's registry). With none registered, the Brief has no Files spaces part.
 */
@Injectable()
export class BriefFilesSpaceRegistry {
  private registered: BriefFilesSpaceSource | undefined;

  register(source: BriefFilesSpaceSource): void {
    this.registered = source;
  }

  /** The part's contents; undefined when nothing is registered. */
  async forWork(work: BriefWork | undefined): Promise<BriefFilesSpaces | undefined> {
    return this.registered?.forWork(work);
  }
}
