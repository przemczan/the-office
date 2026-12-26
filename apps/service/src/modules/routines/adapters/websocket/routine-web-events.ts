import { Injectable, type OnModuleInit } from "@nestjs/common";
import type { RoutineWebEvent } from "@the-office/contracts";
import { WebEventForwarding } from "../../../../platform/websocket/web-event-forwarding.js";
import { RoutineChanged } from "../../domain/routine-events.js";

/** Every change of a Routine reaches the web as `routine.changed`, so its Project's page reads them again. */
@Injectable()
export class RoutineWebEvents implements OnModuleInit {
  constructor(private readonly forwarding: WebEventForwarding) {}

  onModuleInit(): void {
    this.forwarding.forward(
      RoutineChanged,
      ({ projectId, routineId }): Omit<RoutineWebEvent, "occurredAt"> => ({
        type: "routine.changed",
        projectId,
        routineId,
      }),
    );
  }
}
