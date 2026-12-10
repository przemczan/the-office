import { Injectable, type OnApplicationBootstrap } from "@nestjs/common";
import { CredentialMask } from "../domain/credential-mask.js";
import { FilesSpaceRepository } from "../ports/files-space-repository.js";

/**
 * Every storage credential kept, hidden in what The Office keeps and shows (spec §2.17, "Storage
 * credentials"): Conversations masks Threads' output with it through the composition root. Read
 * as The Office starts and again after each change to a Files space's credentials or name, so a
 * placeholder follows a rename.
 */
@Injectable()
export class FilesSpaceCredentialMasks implements OnApplicationBootstrap {
  private current = CredentialMask.NONE;
  /** The newest read started, so an older one finishing late never replaces it. */
  private reads = 0;

  constructor(private readonly repository: FilesSpaceRepository) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.refresh();
  }

  /** Reads every credential again. */
  async refresh(): Promise<void> {
    const read = ++this.reads;
    const mask = CredentialMask.ofEvery(await this.repository.everyCredential());
    if (read === this.reads) this.current = mask;
  }

  mask(text: string): string {
    return this.current.mask(text);
  }
}
