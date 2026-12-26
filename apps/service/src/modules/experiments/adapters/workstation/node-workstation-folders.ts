import { realpath, stat } from "node:fs/promises";
import { Injectable } from "@nestjs/common";
import { WorkstationFolders } from "../../ports/workstation-folders.js";

@Injectable()
export class NodeWorkstationFolders extends WorkstationFolders {
  async resolved(folder: string): Promise<string | undefined> {
    try {
      const path = await realpath(folder);
      return (await stat(path)).isDirectory() ? path : undefined;
    } catch {
      return undefined;
    }
  }
}
