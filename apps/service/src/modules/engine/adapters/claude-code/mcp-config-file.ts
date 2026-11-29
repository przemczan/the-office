import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import type { McpSdkServerConfig } from "@anthropic-ai/claude-agent-sdk";
import {
  ownerOnlyFolder,
  writeOwnerOnlyFile,
} from "../../../../platform/files/owner-only-files.js";
import type { McpServerConfig } from "./session-mcp-servers.js";

/** What the binary reads from `--mcp-config`. */
export interface McpConfig {
  readonly mcpServers: Readonly<Record<string, McpServerConfig | McpSdkServerConfig>>;
}

/**
 * A session's MCP config, Server values and secrets among them, in a file only its owner may read,
 * since a command line is open to every process of the user, an Agent's own commands included (spec
 * §6, Secrets). It sits in the session's folder of the Office data directory, beside the skills
 * folder, not in it: the Office rules refuse it. Each start and resume writes its own file, so ending
 * a session never removes the one its resume has just written.
 */
export class McpConfigFile {
  private constructor(readonly path: string) {}

  static async write(
    sessionsFolder: string,
    sessionId: string,
    config: McpConfig,
  ): Promise<McpConfigFile> {
    const folder = await ownerOnlyFolder(join(sessionsFolder, sessionId));
    const path = join(folder, `mcp-config-${randomUUID()}.json`);
    await writeOwnerOnlyFile(path, JSON.stringify(config), "wx");
    return new McpConfigFile(path);
  }

  async remove(): Promise<void> {
    await rm(this.path, { force: true });
  }
}
