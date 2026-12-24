import { Injectable } from "@nestjs/common";
import { KeyedLocks } from "../../../platform/locks/keyed-locks.js";
import {
  allowsAnyCommand,
  refuseUnconfirmed,
  type FullAccessConfirmation,
} from "../domain/full-access.js";
import { InstalledAppRefused } from "../domain/installed-app-refused.js";
import type { Permissions } from "../domain/permissions.js";
import type { UserMention } from "../domain/server.js";
import { ServerKeys } from "../ports/server-keys.js";
import { InstalledApps, type AppOnServer } from "./installed-apps.js";
import { ServerQuestions } from "./server-questions.js";

/**
 * Turns Full access on and off in The Office, and asks the Server for its side (spec §2.18, "Full
 * access"). The user's alone, so no Office tool calls it.
 */
@Injectable()
export class FullAccessSwitch {
  /** By app: its key's file and the public half kept with it change together. */
  private readonly locks = new KeyedLocks();

  constructor(
    private readonly apps: InstalledApps,
    private readonly questions: ServerQuestions,
    private readonly keys: ServerKeys,
  ) {}

  /** Sets what Agents may do. Any command leaving Off turns Full access on, once confirmed. */
  changePermissions(
    id: string,
    permissions: Permissions,
    confirmation: FullAccessConfirmation | undefined,
    user: UserMention,
  ): Promise<AppOnServer> {
    return this.locks.run(id, () => this.change(id, permissions, confirmation, user));
  }

  /** Turn it off: Any command goes to Off and its key is deleted; the other settings stay. */
  turnOff(id: string, user: UserMention): Promise<AppOnServer> {
    return this.locks.run(id, async () => {
      // Read under the lock, so a setting saved just before stays as it was saved.
      const { app } = await this.apps.get(id);
      const permissions: Permissions = { ...app.permissions, "any-command": "off" };
      return this.change(id, permissions, undefined, user);
    });
  }

  /** Check it: asks the Server whether its second account is there, running nothing. */
  async check(id: string, user: UserMention): Promise<AppOnServer> {
    const found = await this.apps.get(id);
    if (found.app.fullAccess === null) {
      throw new InstalledAppRefused(["Full access is off. Turn it on under Permissions first."]);
    }
    const checked = await this.questions.checkFullAccess(await this.questions.trusted(found), user);
    if ("failure" in checked) throw new InstalledAppRefused([checked.failure]);
    return this.apps.get(id);
  }

  private async change(
    id: string,
    permissions: Permissions,
    confirmation: FullAccessConfirmation | undefined,
    user: UserMention,
  ): Promise<AppOnServer> {
    const found = await this.apps.get(id);
    if (!allowsAnyCommand(permissions)) {
      const changed = await this.apps.changePermissions(id, permissions, user);
      await this.keys.removeFullAccess(id);
      return changed;
    }
    if (found.app.fullAccess !== null) return this.apps.changePermissions(id, permissions, user);
    await this.refuseUnconfirmed(found, confirmation);
    const publicKey = await this.keys.make(id, "full-access");
    try {
      return await this.apps.changePermissions(id, permissions, user, publicKey);
    } catch (error) {
      // Such as the app removed meanwhile: no key outlives it.
      await this.keys.removeFullAccess(id);
      throw error;
    }
  }

  private async refuseUnconfirmed(
    { server }: AppOnServer,
    confirmation: FullAccessConfirmation | undefined,
  ): Promise<void> {
    const there = (await this.apps.list()).filter((other) => other.server.id === server.id);
    refuseUnconfirmed(
      server,
      there.map(({ app }) => app),
      confirmation,
    );
  }
}
