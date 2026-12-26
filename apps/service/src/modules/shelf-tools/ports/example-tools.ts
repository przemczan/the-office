import type { ShelfToolDetails } from "../domain/shelf-tool.js";
import type { WrittenFile } from "../domain/tool-files.js";

/** An example tool that comes with The Office (spec §2.19, "Examples"). */
export interface ExampleTool extends ShelfToolDetails {
  readonly key: string;
}

export abstract class ExampleTools {
  /** Every example, by name. */
  abstract all(): Promise<readonly ExampleTool[]>;

  abstract files(key: string): Promise<readonly WrittenFile[]>;
}
