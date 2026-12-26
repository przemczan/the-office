import type { UserMention } from "../domain/shelf-tool.js";
import type { FolderPlace } from "./tool-file-store.js";

/** The one folder of a Files space that holds the tools' own (spec §2.17, "The tools' folder"). */
export abstract class ToolsFolderSetting {
  /** The path is null once the folder is gone; undefined while none is chosen. */
  abstract current(): Promise<(FolderPlace & { readonly path: string | null }) | undefined>;
  /** Refuses (`ShelfToolRefused`) a folder that `set` would. */
  abstract check(choice: FolderPlace): Promise<void>;
  abstract set(choice: FolderPlace, by: UserMention): Promise<void>;
}
