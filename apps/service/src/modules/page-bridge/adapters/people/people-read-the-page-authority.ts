import { Injectable } from "@nestjs/common";
import { RoleCards } from "../../../people/index.js";
import { OperateThePageAuthority, ReadThePageAuthority } from "../../ports/threads.js";

/** Whether the Role's card allows Read the page now, read from the card on each call. */
@Injectable()
export class PeopleReadThePageAuthority extends ReadThePageAuthority {
  constructor(private readonly roleCards: RoleCards) {
    super();
  }

  async allows(roleKey: string): Promise<boolean> {
    const found = await this.roleCards.find(roleKey);
    return found?.authority.readThePage?.kind === "allowed";
  }
}

/** Whether the Role's card allows Operate the page now, read from the card on each call. */
@Injectable()
export class PeopleOperateThePageAuthority extends OperateThePageAuthority {
  constructor(private readonly roleCards: RoleCards) {
    super();
  }

  async allows(roleKey: string): Promise<boolean> {
    const found = await this.roleCards.find(roleKey);
    return found?.authority.operateThePage?.kind === "allowed";
  }
}
