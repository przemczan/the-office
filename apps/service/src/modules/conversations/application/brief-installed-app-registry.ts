import { Injectable } from "@nestjs/common";
import type { BriefInstalledApp } from "../domain/brief.js";
import type { BriefInstalledAppSource } from "../ports/brief-installed-apps.js";
import type { BriefWork } from "../ports/brief-work.js";

/**
 * The Brief's Installed apps part, given by Installed apps as The Office starts through the
 * composition root: Installed apps opens chats through Conversations, so Conversations can't ask it
 * directly (the module template's registry). With none registered, the Brief has no such part.
 */
@Injectable()
export class BriefInstalledAppRegistry {
  private registered: BriefInstalledAppSource | undefined;

  register(source: BriefInstalledAppSource): void {
    this.registered = source;
  }

  /** The apps the part names; none when nothing is registered. */
  async forPerson(
    roleKey: string,
    work: BriefWork | undefined,
  ): Promise<readonly BriefInstalledApp[]> {
    return (await this.registered?.forPerson(roleKey, work)) ?? [];
  }
}
