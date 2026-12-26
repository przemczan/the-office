import { Injectable } from "@nestjs/common";
import { SharedTabs } from "../../../page-bridge/index.js";
import { OperatedTabs } from "../../ports/operated-tabs.js";

@Injectable()
export class PageBridgeOperatedTabs extends OperatedTabs {
  constructor(private readonly sharedTabs: SharedTabs) {
    super();
  }

  isOperated(signedInDeviceId: string): boolean {
    return this.sharedTabs.allowsEvalOn(signedInDeviceId);
  }
}
