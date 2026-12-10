import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleInit } from "@nestjs/common";
import {
  FilesSpaceMentionRegistry,
  ThreadLinkedFrom,
  type FilesSpaceMentionSource,
  type MentionedEntryState,
} from "./modules/conversations/index.js";
import {
  FilesSpaceChangeNotices,
  FilesSpaceLinkedFrom,
  FilesSpaceLinkSource,
  FilesSpaceSearch,
  type FilesSpaceChangeNotice,
  type FilesSpaceSearchHit,
} from "./modules/files/index.js";
import { StageRunEnded } from "./modules/pipelines/index.js";
import {
  FilesSpaceEntries,
  FilesSpaceEntriesFound,
  FilesSpaceWorkChanges,
  HandoverNoteMentions,
  WorkLinkedFrom,
  type FilesSpaceEntryFound,
} from "./modules/work/index.js";
import { EventBus } from "./platform/events/event-bus.js";

/**
 * Links Work and Conversations to the Files spaces (spec §2.17, "Linking files and folders"; §5.3,
 * "Files is reached through ports of the reader's own"). Files reads Work and Conversations through
 * ports bound to them, so neither can ask Files directly: the composition root fills their
 * registries with Files' link source and its search by name, adds their Linked-from fillers to Files' registry, hears
 * Files' changes for the work's History, and records a Handover note's Mentions as its Stage run ends.
 */
@Injectable()
export class FilesSpaceWorkRegistration implements OnModuleInit, OnApplicationBootstrap {
  private readonly logger = new Logger(FilesSpaceWorkRegistration.name);

  constructor(
    private readonly linkSource: FilesSpaceLinkSource,
    private readonly linkedFrom: FilesSpaceLinkedFrom,
    private readonly changeNotices: FilesSpaceChangeNotices,
    private readonly workEntries: FilesSpaceEntries,
    private readonly filesSpaceSearch: FilesSpaceSearch,
    private readonly workEntriesFound: FilesSpaceEntriesFound,
    private readonly workLinkedFrom: WorkLinkedFrom,
    private readonly workChanges: FilesSpaceWorkChanges,
    private readonly handoverNoteMentions: HandoverNoteMentions,
    private readonly mentionSources: FilesSpaceMentionRegistry,
    private readonly threadLinkedFrom: ThreadLinkedFrom,
    private readonly events: EventBus,
  ) {}

  onModuleInit(): void {
    this.workEntries.register(this.linkSource);
    this.workEntriesFound.register({
      byName: async (query) => (await this.filesSpaceSearch.search(query)).map(toEntryFound),
    });
    this.mentionSources.register(this.mentionSource());
    this.linkedFrom.add("work", this.workLinkedFrom);
    this.linkedFrom.add("conversations", this.threadLinkedFrom);
    this.changeNotices.add({ changed: (notice) => this.recordForWork(notice) });
    this.events.subscribe(StageRunEnded, ({ taskId }) =>
      this.handoverNoteMentions.recordFor(taskId),
    );
  }

  /** Catches up the Handover notes of Stage runs that ended while The Office was down. */
  async onApplicationBootstrap(): Promise<void> {
    // A catch-up that fails never stops The Office starting: the next Stage run's end catches up.
    await this.handoverNoteMentions.recordForStarted().catch((error: unknown) => {
      this.logger.warn(`The Handover notes' Mentions were not caught up: ${String(error)}`);
    });
  }

  private mentionSource(): FilesSpaceMentionSource {
    return {
      statesOf: async (addresses) =>
        (await this.linkSource.statesOf(addresses)).map((state): MentionedEntryState => {
          switch (state.state) {
            case "there":
              return {
                state: "there",
                filesSpaceName: state.filesSpaceName,
                kind: state.entry.kind,
                name: state.entry.path === "" ? state.filesSpaceName : state.entry.name,
                path: state.entry.path,
              };
            case "unreachable":
              return {
                state: "unreachable",
                filesSpaceName: state.filesSpaceName,
                error: state.unreachable.error,
              };
            default:
              return state;
          }
        }),
      readFolder: ({ roleKey }, address, limit) =>
        this.linkSource.readFolderAs(roleKey, address, limit),
    };
  }

  /** An Agent's change for a Task or an Initiative goes on its History; a user's or a chat's never. */
  private async recordForWork({ madeBy, ...change }: FilesSpaceChangeNotice): Promise<void> {
    const { author, askedBy, threadId } = madeBy;
    if (author.kind !== "person" || threadId === undefined || askedBy === null) return;
    if (askedBy.kind === "chat") return;
    await this.workChanges.record({
      work: { kind: askedBy.kind, id: askedBy.id },
      threadId,
      roleKey: author.roleKey,
      change: {
        change: change.change,
        filesSpaceId: change.filesSpaceId,
        entryId: change.entryId,
        path: change.path,
        toPath: change.toPath,
      },
      at: change.at,
    });
  }
}

/** A hit of Files' search by name as the top bar's search shows it, with the folder it is in. */
function toEntryFound({ filesSpaceName, entry }: FilesSpaceSearchHit): FilesSpaceEntryFound {
  const slash = entry.path.lastIndexOf("/");
  return {
    id: entry.id,
    filesSpaceId: entry.filesSpaceId,
    filesSpaceName,
    kind: entry.kind,
    mediaType: entry.mediaType,
    text: entry.text,
    name: entry.name,
    folderPath: slash === -1 ? "" : entry.path.slice(0, slash),
  };
}
