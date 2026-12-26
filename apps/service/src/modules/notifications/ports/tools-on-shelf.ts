import type { NamedTool } from "../domain/notification.js";

/** The Shelf tools on the shelf, by name; the composition root binds it. */
export abstract class ToolsOnShelf {
  abstract onShelf(): Promise<readonly NamedTool[]>;
}
