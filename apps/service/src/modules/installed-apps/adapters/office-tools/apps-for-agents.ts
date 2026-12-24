import { Injectable } from "@nestjs/common";
import { agentCallOutcome, type AuthorityGroup } from "@the-office/contracts";
import { heldToCap, RoleCards, type AuthorityInEffect } from "../../../people/index.js";
import { InstalledApps, type AppOnServer } from "../../application/installed-apps.js";
import { MARK_LABELS, type InstalledApp } from "../../domain/installed-app.js";
import { isChange, OPERATION_LABELS, OPERATIONS, type Operation } from "../../domain/operations.js";
import { isSeenByAgents, permissionFor } from "../../domain/permissions.js";

/** An Installed app an Agent may see, with its Project's name. */
export interface SeenApp extends AppOnServer {
  readonly projectName: string;
}

/** An Installed app as a Brief and `list_installed_apps` name it to one person. */
export interface AppForPerson {
  readonly id: string;
  readonly name: string;
  readonly projectName: string;
  readonly serverName: string;
  /** Production or Test, in words. */
  readonly mark: string;
  /** What the person may do there, in words, their Role card counted in. */
  readonly mayDo: string;
}

/** The Installed apps as Agents meet them: never one with every setting Off (spec §2.18, "Permissions"). */
@Injectable()
export class AppsForAgents {
  constructor(
    private readonly apps: InstalledApps,
    private readonly roleCards: RoleCards,
  ) {}

  /** Those of the Projects named, or of every Project without any named. */
  async seen(projectIds?: readonly string[]): Promise<readonly SeenApp[]> {
    const found = await this.apps.listEverywhere();
    return found.filter(
      ({ app }) => isSeenByAgents(app.permissions) && (projectIds?.includes(app.projectId) ?? true),
    );
  }

  /** As a Brief names them to whoever fills the Role; none when nobody does. */
  async forPerson(
    roleKey: string,
    projectIds?: readonly string[],
  ): Promise<readonly AppForPerson[]> {
    const seen = await this.seen(projectIds);
    const mayDo = seen.length === 0 ? undefined : await this.mayDoOf(roleKey);
    if (mayDo === undefined) return [];
    return seen.map(({ app, server, projectName }) => ({
      id: app.id,
      name: app.name,
      projectName,
      serverName: server.name,
      mark: MARK_LABELS[app.mark],
      mayDo: mayDo(app),
    }));
  }

  /** What the person may do on an app, in words; undefined when nobody fills the Role. */
  async mayDoOf(roleKey: string): Promise<((app: InstalledApp) => string) | undefined> {
    const person = await this.roleCards.find(roleKey);
    if (person === undefined) return undefined;
    const names = new Map(
      (await this.roleCards.hiredPeople()).map(({ roleKey: key, name }) => [key, name]),
    );
    return (app) => mayDoWords(app, roleKey, person.authority, names);
  }
}

/** The Authority group that rules an Agent's call of the operation. */
export function groupOf(
  operation: Operation,
): Extract<AuthorityGroup, "lookAtApps" | "operateApps"> {
  return isChange(operation) ? "operateApps" : "lookAtApps";
}

function mayDoWords(
  app: InstalledApp,
  roleKey: string,
  authority: AuthorityInEffect,
  names: ReadonlyMap<string, string>,
): string {
  const words = OPERATIONS.flatMap((operation) => {
    const permission = permissionFor(app.permissions, operation);
    // An operation that is Off is never told of.
    if (permission === "off") return [];
    const outcome = outcomeWords(permission, roleKey, authority, operation, names);
    const command = app.commands[operation] === undefined ? ", but it has no command yet" : "";
    return [`${OPERATION_LABELS[operation]}: ${outcome}${command}`];
  });
  return words.join("; ");
}

function outcomeWords(
  permission: Parameters<typeof agentCallOutcome>[0],
  roleKey: string,
  authority: AuthorityInEffect,
  operation: Operation,
  names: ReadonlyMap<string, string>,
): string {
  const setting = authority[groupOf(operation)];
  if (setting.kind === "own-and-others" || setting.kind === "places-and-elsewhere") {
    throw new Error(`The Authority row ${groupOf(operation)} holds a pair of values.`);
  }
  const outcome = agentCallOutcome(permission, heldToCap(roleKey, groupOf(operation), setting));
  switch (outcome.kind) {
    case "runs":
      return "runs";
    case "asks-the-user":
      return "waits for the user's approval";
    case "asks-a-person":
      return `waits for the approval of ${names.get(outcome.role) ?? outcome.role}`;
    case "refused":
      return "refused by your Role card";
  }
}
