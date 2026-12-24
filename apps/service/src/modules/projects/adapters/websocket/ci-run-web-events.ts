import { Injectable, type OnModuleInit } from "@nestjs/common";
import type { CiRunWebEvent } from "@the-office/contracts";
import { WebEventForwarding } from "../../../../platform/websocket/web-event-forwarding.js";
import { CiFailuresChanged } from "../../domain/ci-failure-events.js";
import { CiRunsChecked } from "../../domain/ci-run-events.js";

/** A Project's CI runs, or what came of its failed ones, changed: an open page refetches them. */
@Injectable()
export class CiRunWebEvents implements OnModuleInit {
  constructor(private readonly forwarding: WebEventForwarding) {}

  onModuleInit(): void {
    this.forwarding.forward(CiRunsChecked, changed);
    this.forwarding.forward(CiFailuresChanged, changed);
  }
}

function changed(): Omit<CiRunWebEvent, "occurredAt"> {
  return { type: "ci-runs.changed" };
}
