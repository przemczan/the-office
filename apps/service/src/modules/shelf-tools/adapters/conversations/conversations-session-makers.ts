import { Injectable } from "@nestjs/common";
import { AllowChanges, SessionThreads, ThreadService } from "../../../conversations/index.js";
import { RoleCards, sidesOf } from "../../../people/index.js";
import { SessionMakers, type SessionMaker } from "../../ports/session-makers.js";

@Injectable()
export class ConversationsSessionMakers extends SessionMakers {
  constructor(
    private readonly sessions: SessionThreads,
    private readonly roleCards: RoleCards,
    private readonly threads: ThreadService,
    private readonly allowChanges: AllowChanges,
  ) {
    super();
  }

  async makerIn(sessionId: string): Promise<SessionMaker | undefined> {
    const roleKey = await this.sessions.personInSession(sessionId);
    if (roleKey === undefined) return undefined;
    const [askedBy, threadId, role] = await Promise.all([
      this.sessions.askedByInSession(sessionId),
      this.sessions.threadInSession(sessionId),
      this.roleCards.find(roleKey),
    ]);
    const runsAnything = role?.card.permissionProfile.run === "anything";
    return {
      roleKey,
      askedBy: askedBy && { userId: askedBy.userId, name: askedBy.name },
      threadId,
      mayUseWeb: role?.card.permissionProfile.web ?? false,
      mayRunAnything:
        runsAnything && threadId !== undefined && (await this.changesAllowedIn(threadId)),
      mayCaptureIdeas: role?.authority.captureIdea.kind === "allowed",
      mayCreateTasks:
        role !== undefined && sidesOf(role.authority.taskRecords)[0].kind === "allowed",
      mayChangeWork:
        role !== undefined &&
        [role.authority.taskRecords, role.authority.ideas].every(isAllowedOnOthersWork),
      mayMoveWork: role !== undefined && isAllowedOnOthersWork(role.authority.movingWork),
      mayReadFiles: role?.authority.readFiles.kind === "allowed",
      mayWriteFiles:
        role !== undefined &&
        sidesOf(role.authority.writeFiles).every(({ kind }) => kind === "allowed"),
      mayLookAtApps: role?.authority.lookAtApps.kind === "allowed",
    };
  }

  /** No Thread a tool is made in runs commands but the Caretaker's with Allow changes on (spec §6). */
  private async changesAllowedIn(threadId: string): Promise<boolean> {
    return (await this.allowChanges.inThread(await this.threads.read(threadId))) ?? false;
  }
}

function isAllowedOnOthersWork(setting: Parameters<typeof sidesOf>[0]): boolean {
  return sidesOf(setting)[1].kind === "allowed";
}
