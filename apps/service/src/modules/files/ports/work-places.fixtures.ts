import { Readable } from "node:stream";
import { Injectable } from "@nestjs/common";
import { AttachmentContents, type AttachmentFileFound } from "./attachment-contents.js";
import { RoleAuthorities, type ReadFilesSetting } from "./role-authorities.js";
import { WorkPlaces, type WorkOfThread, type WorkPlacesOfWork } from "./work-places.js";
import { WorkWorktrees, type WorktreeOfSession } from "./work-worktrees.js";

/** Work's places by session, as a test sets them; a session not set is on no work. */
@Injectable()
export class WorkPlacesForTests extends WorkPlaces {
  readonly sessions = new Map<string, WorkPlacesOfWork>();

  ofSession(sessionId: string): Promise<WorkPlacesOfWork | undefined> {
    return Promise.resolve(this.sessions.get(sessionId));
  }

  ofWork(work: WorkOfThread): Promise<WorkPlacesOfWork> {
    const found = [...this.sessions.values()].find(
      (each) => each.work.kind === work.kind && each.work.id === work.id,
    );
    return Promise.resolve(found ?? { work, projectIds: [], linkedEntries: [] });
  }
}

/** The Task's worktree by session, as a test sets it; a session not set has none. */
@Injectable()
export class WorkWorktreesForTests extends WorkWorktrees {
  readonly sessions = new Map<string, string>();

  ofSession(sessionId: string): Promise<WorktreeOfSession | undefined> {
    const path = this.sessions.get(sessionId);
    return Promise.resolve(path === undefined ? undefined : { path });
  }
}

/** File Attachments by id, as a test sets them; any other id is no Attachment. */
@Injectable()
export class AttachmentContentsForTests extends AttachmentContents {
  readonly files = new Map<
    string,
    { readonly name: string; readonly mediaType: string; readonly content: string }
  >();
  readonly links = new Map<string, string>();

  fileOf(attachmentId: string): Promise<AttachmentFileFound> {
    const link = this.links.get(attachmentId);
    if (link !== undefined) {
      return Promise.resolve({ found: "not-a-file", words: `${link} is a link, not a file.` });
    }
    const file = this.files.get(attachmentId);
    if (file === undefined) {
      return Promise.resolve({ found: "none", words: `There is no Attachment "${attachmentId}".` });
    }
    const bytes = Buffer.from(file.content);
    return Promise.resolve({
      found: "file",
      name: file.name,
      mediaType: file.mediaType,
      size: bytes.byteLength,
      open: () => Promise.resolve(Readable.from([bytes])),
    });
  }
}

/** Each Role's Read files, as a test sets it; a Role not set is filled by nobody. */
@Injectable()
export class RoleAuthoritiesForTests extends RoleAuthorities {
  readonly readFiles = new Map<string, ReadFilesSetting>();

  find(
    roleKey: string,
  ): Promise<{ readonly authority: { readonly readFiles: ReadFilesSetting } } | undefined> {
    const readFiles = this.readFiles.get(roleKey);
    return Promise.resolve(readFiles === undefined ? undefined : { authority: { readFiles } });
  }
}
