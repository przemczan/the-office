import { Injectable } from "@nestjs/common";
import type { ShelfToolMention } from "../domain/mention.js";
import type { ShelfToolMentionSource } from "../ports/shelf-tool-mentions.js";

/**
 * Reads the Shelf tools a message mentions, through Shelf tools, which registers its source as The
 * Office starts. With none registered, each reads as one that isn't on the shelf.
 */
@Injectable()
export class ShelfToolMentionRegistry {
  private registered: ShelfToolMentionSource | undefined;

  register(source: ShelfToolMentionSource): void {
    this.registered = source;
  }

  async recordFor(mention: ShelfToolMention): Promise<string | undefined> {
    return this.registered?.recordFor(mention);
  }
}
