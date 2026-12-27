import { Injectable } from "@nestjs/common";

/** A module that keeps files in folders of its own, such as the Tool shelf for its tools. */
export interface KeptFolderHolder {
  /** The entries' ids of the folders it keeps now. */
  keptFolderIds(): Promise<readonly string[]>;
}

/**
 * The registry of the modules that keep files in folders (spec §2.19.1, "Files"): Files never
 * imports them, so each adds itself as The Office starts.
 */
@Injectable()
export class KeptFolderHolders {
  private readonly holders: KeptFolderHolder[] = [];

  add(holder: KeptFolderHolder): void {
    this.holders.push(holder);
  }

  async folderIds(): Promise<readonly string[]> {
    return (await Promise.all(this.holders.map((holder) => holder.keptFolderIds()))).flat();
  }
}
