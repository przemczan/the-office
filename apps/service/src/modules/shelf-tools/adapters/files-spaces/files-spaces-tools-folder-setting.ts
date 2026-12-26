import { Injectable } from "@nestjs/common";
import { ToolsFolder } from "../../../files/index.js";
import type { UserMention } from "../../domain/shelf-tool.js";
import type { FolderPlace } from "../../ports/tool-file-store.js";
import { ToolsFolderSetting } from "../../ports/tools-folder-setting.js";
import { forUser } from "./files-refusals.js";

/** The tools' folder as Files keeps it. */
@Injectable()
export class FilesSpacesToolsFolderSetting extends ToolsFolderSetting {
  constructor(private readonly toolsFolder: ToolsFolder) {
    super();
  }

  async current(): Promise<(FolderPlace & { readonly path: string | null }) | undefined> {
    const shown = await this.toolsFolder.current();
    return (
      shown && { filesSpaceId: shown.filesSpaceId, folderId: shown.folderId, path: shown.path }
    );
  }

  check(choice: FolderPlace): Promise<void> {
    return forUser(() => this.toolsFolder.check(choice));
  }

  async set(choice: FolderPlace, user: UserMention): Promise<void> {
    await forUser(() =>
      this.toolsFolder.set(choice, { author: { kind: "user", user }, askedBy: null }),
    );
  }
}
