import { Injectable } from "@nestjs/common";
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
