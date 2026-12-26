import { Injectable } from "@nestjs/common";
import { ToolCallRefused } from "../domain/tool-call.js";

/**
 * Keeps a tool's writes and the move of its folder apart: the move waits for the writes under way,
 * and refuses new ones until it ended. Reads pass it by.
 */
@Injectable()
export class FolderWriteGate {
  private readonly writes = new Map<string, Set<Promise<unknown>>>();
  private readonly closed = new Set<string>();

  async writing<Result>(toolId: string, write: () => Promise<Result>): Promise<Result> {
    if (this.closed.has(toolId)) {
      throw new ToolCallRefused(
        "files-read-only",
        "This tool's folder is being moved, so nothing can be written until that is done.",
      );
    }
    const underWay = this.writes.get(toolId) ?? new Set();
    this.writes.set(toolId, underWay);
    const writing = write();
    underWay.add(writing);
    try {
      return await writing;
    } finally {
      underWay.delete(writing);
      if (underWay.size === 0) this.writes.delete(toolId);
    }
  }

  /** Runs `move` once no write is under way, and lets none start until it ended. */
  async withoutWrites<Result>(toolId: string, move: () => Promise<Result>): Promise<Result> {
    this.closed.add(toolId);
    try {
      await Promise.allSettled(this.writes.get(toolId) ?? []);
      return await move();
    } finally {
      this.closed.delete(toolId);
    }
  }
}
