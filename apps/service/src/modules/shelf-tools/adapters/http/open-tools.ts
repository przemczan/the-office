import { Injectable } from "@nestjs/common";
import type { ShelfTool as ShelfToolResponse } from "@the-office/contracts";
import { ShelfTools } from "../../application/shelf-tools.js";
import { ToolRuns } from "../../application/tool-runs.js";
import { ToolSecrets } from "../../application/tool-secrets.js";
import { ToolThreads } from "../../ports/tool-threads.js";
import { toToolResponse } from "./shelf-tool-responses.js";

/** An open tool as every route answers it, with its versions and the Threads they were made in. */
@Injectable()
export class OpenTools {
  constructor(
    private readonly tools: ShelfTools,
    private readonly threads: ToolThreads,
    private readonly runs: ToolRuns,
    private readonly secrets: ToolSecrets,
  ) {}

  async response(toolId: string): Promise<ShelfToolResponse> {
    const [tool, versions, secrets] = await Promise.all([
      this.tools.get(toolId),
      this.tools.versions(toolId),
      this.secrets.set(toolId),
    ]);
    return toToolResponse(
      tool,
      versions,
      secrets,
      await this.chatsOf(versions),
      this.runs.waitsWhy(toolId),
    );
  }

  private async chatsOf(
    versions: readonly { readonly threadId: string | null }[],
  ): Promise<ReadonlyMap<string, string>> {
    const threadIds = [...new Set(versions.flatMap(({ threadId }) => threadId ?? []))];
    const chats = await Promise.all(
      threadIds.map(async (threadId) => [threadId, await this.threads.chatOf(threadId)] as const),
    );
    return new Map(
      chats.flatMap(([threadId, chat]) => (chat === undefined ? [] : [[threadId, chat]])),
    );
  }
}
