import { Injectable, Optional } from "@nestjs/common";
import { readEach } from "../../../platform/database/fan-out.js";
import { PersonRecords } from "../../people/index.js";
import {
  eachMentionOnce,
  type FilesSpaceMention,
  type MentionedFilesSpaceEntry,
} from "../domain/files-space-mention.js";
import { decisionRecordText, type Mention, type MentionedRecord } from "../domain/mention.js";
import { openPageToGive, type OpenPage, type OpenPageRecord } from "../domain/open-page.js";
import { ThreadFilesSpaceMentions, type MentionReader } from "../ports/files-space-mentions.js";
import { ProjectRecordSource } from "../ports/project-record-source.js";
import { ThreadRepository } from "../ports/thread-repository.js";
import { FilesSpaceMentionRegistry } from "./files-space-mention-registry.js";
import { ServerMentionRegistry } from "./server-mention-registry.js";
import { ShelfToolMentionRegistry } from "./shelf-tool-mention-registry.js";
import { WorkRecords } from "./work-records.js";

/**
 * Reads the records the user mentions in a message, and the Open page's (spec §2.4): Decisions
 * from this module's own, Tasks, Initiatives and Ideas, people, Projects, Servers, Installed apps and
 * Shelf tools from the modules keeping them.
 */
@Injectable()
export class MentionedRecords {
  constructor(
    private readonly repository: ThreadRepository,
    private readonly work: WorkRecords,
    private readonly people: PersonRecords,
    private readonly projects: ProjectRecordSource,
    // Left out by test apps that give no files or folders with a message.
    @Optional() private readonly filesSpaces?: FilesSpaceMentionRegistry,
    @Optional() private readonly filesSpaceMentions?: ThreadFilesSpaceMentions,
    // Left out by test apps without Installed apps.
    @Optional() private readonly servers?: ServerMentionRegistry,
    // Left out by test apps without Shelf tools.
    @Optional() private readonly shelfTools?: ShelfToolMentionRegistry,
  ) {}

  /**
   * Each mentioned record as it stands now, in the order mentioned, as the person answering, in the
   * Role keyed `roleKey`, may read it.
   */
  async read(roleKey: string, mentions: readonly Mention[]): Promise<MentionedRecord[]> {
    return readEach(mentions, async (mention) => ({
      mention,
      text: await this.textOf(roleKey, mention),
    }));
  }

  /**
   * Each file or folder the message mentions, then each one a mentioned Decision's context
   * mentions, as it stands now (spec §2.17, "Agents and links"), each once.
   */
  async filesSpaceEntries(
    reader: MentionReader,
    mentions: readonly FilesSpaceMention[],
    records: readonly Mention[],
  ): Promise<MentionedFilesSpaceEntry[]> {
    const decisionIds = records.flatMap((record) =>
      record.kind === "decision" ? [record.decisionId] : [],
    );
    const inDecisions =
      decisionIds.length > 0 && this.filesSpaceMentions
        ? await this.filesSpaceMentions.inDecisions(decisionIds)
        : [];
    const all = eachMentionOnce(mentions, inDecisions);
    if (all.length === 0) return [];
    return this.filesSpaces
      ? this.filesSpaces.read(reader, all)
      : all.map((mention) => ({ mention, state: undefined }));
  }

  /** The Open page's record as it stands now. */
  async openPage(page: OpenPage): Promise<OpenPageRecord> {
    return { page, text: await this.openPageText(page) };
  }

  /**
   * The Open page's record for a message to the Thread's running or resumed session, unless the
   * session has it already from an earlier message on the same page or a Mention of it. Read before
   * the message is logged, so the log holds only the messages before it.
   */
  async openPageOfRunningSession(
    threadId: string,
    openPage: OpenPage | undefined,
    mentions: readonly Mention[],
  ): Promise<OpenPageRecord | undefined> {
    if (!openPage) return undefined;
    const log = await this.repository.messages(threadId);
    const page = openPageToGive({ openPage, mentions, log, newSession: false });
    return page && (await this.openPage(page));
  }

  private openPageText(page: OpenPage): Promise<string | undefined> {
    switch (page.kind) {
      case "task":
        return this.work.taskRecord(page.taskId);
      case "initiative":
        return this.work.initiativeRecord(page.initiativeId);
      case "idea":
        return this.work.ideaRecord(page.ideaId);
      case "person":
        return this.people.of(page.roleKey);
      case "project":
        return this.projects.of(page.projectId);
      case "roadmap":
        return this.work.roadmapRecord(page.roadmapId);
    }
  }

  private async textOf(roleKey: string, mention: Mention): Promise<string | undefined> {
    switch (mention.kind) {
      case "task":
        return this.work.taskRecord(mention.taskId);
      case "initiative":
        return this.work.initiativeRecord(mention.initiativeId);
      case "idea":
        return this.work.ideaRecord(mention.ideaId);
      case "decision": {
        const decision = await this.repository.decision(mention.decisionId);
        if (!decision) return undefined;
        const taskRecord =
          decision.taskId === undefined ? undefined : await this.work.taskRecord(decision.taskId);
        return decisionRecordText(decision, taskRecord);
      }
      case "server":
      case "installed-app":
        return this.servers?.recordFor(roleKey, mention);
      case "shelf-tool":
        return this.shelfTools?.recordFor(mention);
    }
  }
}
