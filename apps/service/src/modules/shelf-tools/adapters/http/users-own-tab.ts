import { Injectable } from "@nestjs/common";
import { ShelfToolRefused } from "../../domain/shelf-tool-refused.js";
import { ToolCallRefused } from "../../domain/tool-call.js";
import { OperatedTabs } from "../../ports/operated-tabs.js";

const STOP_SHARING = "Stop sharing this tab first.";

/** Keeps what the users alone do from a tab an Agent may operate (spec §2.19, "Who gives access"). */
@Injectable()
export class UsersOwnTab {
  constructor(private readonly operatedTabs: OperatedTabs) {}

  refuseShared(signedInDeviceId: string): void {
    if (this.operatedTabs.isOperated(signedInDeviceId)) throw new ShelfToolRefused([STOP_SHARING]);
  }

  /** As `refuseShared`, for a tool's call: a script in that tab could make one in the tool's name. */
  refuseSharedCall(signedInDeviceId: string): void {
    if (this.operatedTabs.isOperated(signedInDeviceId)) {
      throw new ToolCallRefused("not-allowed", STOP_SHARING);
    }
  }
}
