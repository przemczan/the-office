import { Injectable, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { ShelfToolRecordChanged } from "../domain/shelf-tool-events.js";
import type { ShelfTool } from "../domain/shelf-tool.js";
import { ToolCallRefused } from "../domain/tool-call.js";
import { anHourBefore, oldestRefusalKept } from "../domain/tool-create.js";
import { declaredSecret, type SecretUse, type SetSecret } from "../domain/tool-secret.js";
import type { RequestRules } from "../ports/internet.js";
import { SecretUsesRepository } from "../ports/secret-uses-repository.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import { ToolSecretsRepository } from "../ports/tool-secrets-repository.js";

export const SECRET_USES_SWEEP = "delete old uses of secrets from the tools' records";

/** What a tool's requests take of its secrets, and what its record keeps of it (spec §2.19.1, "Secrets"). */
@Injectable()
export class ToolSecrets implements OnModuleInit {
  constructor(
    private readonly tools: ShelfToolRepository,
    private readonly secrets: ToolSecretsRepository,
    private readonly uses: SecretUsesRepository,
    private readonly events: EventBus,
    private readonly schedule: Schedule,
  ) {}

  onModuleInit(): void {
    this.schedule.daily(SECRET_USES_SWEEP, () =>
      this.uses.deleteBefore(oldestRefusalKept(this.schedule.now())),
    );
  }

  /** Those set, without their values. */
  set(toolId: string): Promise<readonly SetSecret[]> {
    return this.secrets.set(toolId);
  }

  /**
   * The secret a request names, as the user typed it, and every one set, which its answer may repeat.
   * Only what the version in use names is kept, so a page still open at another gets nothing else.
   */
  async forRequest(
    { id, versionInUse }: ShelfTool,
    name: string | undefined,
  ): Promise<Pick<RequestRules, "secret" | "secretsSet">> {
    const secretsSet = await this.secrets.forRequest(id);
    if (name === undefined) return { secretsSet };
    const secret = secretsSet.find((each) => each.name === name);
    if (secret) return { secret, secretsSet };
    const versions = await this.tools.versions(id);
    const inUse = versions.find(({ number }) => number === versionInUse);
    throw inUse && declaredSecret(inUse.declaration.secrets, name)
      ? new ToolCallRefused(
          "secret-not-set",
          `The secret ${name} isn't set yet. Type it on the tool's Access tab.`,
        )
      : new ToolCallRefused("wrong-call", `This tool names no secret ${JSON.stringify(name)}.`);
  }

  /** Keeps an open page's use; a background run keeps its own. */
  async recordUse(use: Omit<SecretUse, "at">): Promise<void> {
    const at = this.schedule.now();
    const isNew = await this.uses.count({ ...use, at }, anHourBefore(at));
    if (isNew) await this.events.publish(new ShelfToolRecordChanged(use.toolId));
  }
}
