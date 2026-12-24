import { Injectable } from "@nestjs/common";
import type { InstalledApp } from "../domain/installed-app.js";

/** Past it the session that read longest ago is forgotten, and is only shown the Notes again. */
const SESSIONS_KEPT = 500;

/**
 * Which Notes each engine session has read (spec §2.18, "Notes"). Kept in memory: after a restart a
 * session is shown them once more.
 */
@Injectable()
export class NotesRead {
  /** By session, the Notes read of each app, by when they were changed. */
  private readonly bySession = new Map<string, Map<string, number>>();

  mustRead(sessionId: string, { id, notes }: InstalledApp): boolean {
    if (notes.text.trim() === "" || notes.changedAt === null) return false;
    return this.bySession.get(sessionId)?.get(id) !== notes.changedAt.getTime();
  }

  markRead(sessionId: string, { id, notes }: InstalledApp): void {
    if (notes.changedAt === null) return;
    const read = this.bySession.get(sessionId) ?? new Map<string, number>();
    read.set(id, notes.changedAt.getTime());
    this.bySession.delete(sessionId);
    this.bySession.set(sessionId, read);
    const [oldest] = this.bySession.keys();
    if (this.bySession.size > SESSIONS_KEPT && oldest !== undefined) this.bySession.delete(oldest);
  }
}
