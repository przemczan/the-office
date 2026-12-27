import { Injectable } from "@nestjs/common";
import { ShelfToolRefused } from "../domain/shelf-tool-refused.js";
import type { ShelfTool } from "../domain/shelf-tool.js";
import { ExampleTools, type ExampleTool } from "../ports/example-tools.js";
import { FIRST_VERSION, ShelfTools, type MadeIn } from "./shelf-tools.js";

/**
 * The example tools that come with The Office, each listed while no tool on the shelf is made from it.
 * An example made anew takes another key, so a copy of the earlier one doesn't hide it.
 */
@Injectable()
export class ToolExamples {
  constructor(
    private readonly examples: ExampleTools,
    private readonly tools: ShelfTools,
  ) {}

  async notOnShelf(): Promise<readonly ExampleTool[]> {
    const [examples, tools] = await Promise.all([this.examples.all(), this.tools.onShelf()]);
    const onShelf = new Set(tools.map(({ example }) => example));
    return examples.filter(({ key }) => !onShelf.has(key));
  }

  /** Makes a tool of the user's own from the example, under every rule a tool an Agent makes is under. */
  async add(key: string, madeIn: MadeIn): Promise<ShelfTool> {
    const example = (await this.notOnShelf()).find((each) => each.key === key);
    if (!example) {
      throw new ShelfToolRefused([
        "No such example is left to add: it may be on the shelf already.",
      ]);
    }
    const { key: _key, ...details } = example;
    const write = await this.examples.files(key);
    return this.tools.create(
      details,
      { files: { write, edit: [], remove: [] }, changed: FIRST_VERSION },
      madeIn,
      key,
    );
  }
}
