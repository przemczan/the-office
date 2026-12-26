import { Injectable, type OnModuleInit } from "@nestjs/common";
import {
  ShelfToolMentionRegistry,
  type ShelfToolMentionSource,
} from "../../../conversations/index.js";
import { ShelfTools } from "../../application/shelf-tools.js";
import { ShelfToolNotFound } from "../../domain/shelf-tool-refused.js";
import { toolLine } from "../office-tools/words-for-agents.js";

/** Gives whoever answers the record of each tool a message mentions (spec §2.4). */
@Injectable()
export class ShelfToolMentions implements ShelfToolMentionSource, OnModuleInit {
  constructor(
    private readonly registry: ShelfToolMentionRegistry,
    private readonly tools: ShelfTools,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async recordFor({ toolId }: { readonly toolId: string }): Promise<string | undefined> {
    try {
      return `The tool ${toolLine(await this.tools.get(toolId))}\nRead it with read_shelf_tool before you change it.`;
    } catch (error) {
      if (error instanceof ShelfToolNotFound) return undefined;
      throw error;
    }
  }
}
