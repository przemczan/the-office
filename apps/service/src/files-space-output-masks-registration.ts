import { Injectable, type OnModuleInit } from "@nestjs/common";
import { FilesSpaceOutputMaskRegistry } from "./modules/conversations/index.js";
import { FilesSpaceCredentialMasks } from "./modules/files/index.js";

/**
 * Hides every Files space's storage credentials in what sessions write into Threads (spec §2.17,
 * "Storage credentials"). The composition root fills Conversations' own registry, as Files reads
 * Threads' sessions through Conversations.
 */
@Injectable()
export class FilesSpaceOutputMasksRegistration implements OnModuleInit {
  constructor(
    private readonly registry: FilesSpaceOutputMaskRegistry,
    private readonly masks: FilesSpaceCredentialMasks,
  ) {}

  onModuleInit(): void {
    this.registry.register(this.masks);
  }
}
