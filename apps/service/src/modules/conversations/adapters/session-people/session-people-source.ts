import { Injectable, type OnModuleInit } from "@nestjs/common";
import { RoleCards, SessionPeople as PeopleSessionPeople } from "../../../people/index.js";
import {
  SessionPeople as ProjectsSessionPeople,
  type ActingUser,
  type PersonCard,
  type SessionPeopleSource,
} from "../../../projects/index.js";
import {
  SessionPeople as SkillsSessionPeople,
  type SessionPeopleSource as SkillsSessionPeopleSource,
} from "../../../skills/index.js";
import { SessionThreads } from "../../application/session-threads.js";

/**
 * Gives People, Projects and Skills whose engine session an Office action's call comes from, and the user
 * who asked them. Both are read by Conversations, so they can't ask it directly.
 */
@Injectable()
export class SessionPeopleForModules
  implements SessionPeopleSource, SkillsSessionPeopleSource, OnModuleInit
{
  constructor(
    private readonly people: PeopleSessionPeople,
    private readonly projects: ProjectsSessionPeople,
    private readonly skills: SkillsSessionPeople,
    private readonly threads: SessionThreads,
    private readonly roleCards: RoleCards,
  ) {}

  onModuleInit(): void {
    this.people.provide(this);
    this.projects.provide(this);
    this.skills.provide(this);
  }

  personInSession(sessionId: string): Promise<string | undefined> {
    return this.threads.personInSession(sessionId);
  }

  async cardInSession(sessionId: string): Promise<PersonCard | undefined> {
    const roleKey = await this.threads.personInSession(sessionId);
    if (roleKey === undefined) return undefined;
    const card = (await this.roleCards.find(roleKey))?.card;
    return card && { name: card.name, title: card.title };
  }

  taskInSession(sessionId: string): Promise<string | undefined> {
    return this.threads.taskInSession(sessionId);
  }

  threadInSession(sessionId: string): Promise<string | undefined> {
    return this.threads.threadInSession(sessionId);
  }

  async askedByInSession(sessionId: string): Promise<ActingUser | undefined> {
    const user = await this.threads.askedByInSession(sessionId);
    return user && { userId: user.userId, name: user.name };
  }
}
