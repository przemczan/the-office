import { Injectable, type OnModuleInit } from "@nestjs/common";
import { BriefFilesSpaceRegistry } from "./modules/conversations/index.js";
import { FilesSpaceBriefs } from "./modules/files/index.js";

/**
 * Gives the Brief the Files spaces part Files reads (spec §2.5, "The Brief"; §2.17, "The work's
 * places"): every Files space by name and the work's places by path. The composition root fills
 * Conversations' own registry, as Files reads Threads' sessions through Conversations.
 */
@Injectable()
export class BriefFilesSpacesRegistration implements OnModuleInit {
  constructor(
    private readonly registry: BriefFilesSpaceRegistry,
    private readonly briefs: FilesSpaceBriefs,
  ) {}

  onModuleInit(): void {
    this.registry.register({ forWork: (work) => this.briefs.forWork(work) });
  }
}
