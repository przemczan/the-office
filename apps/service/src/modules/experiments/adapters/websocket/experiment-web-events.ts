import { Injectable, type OnModuleInit } from "@nestjs/common";
import type { ExperimentWebEvent } from "@the-office/contracts";
import { WebEventForwarding } from "../../../../platform/websocket/web-event-forwarding.js";
import { ExperimentChanged } from "../../domain/experiment-events.js";

/** Every change of an Experiment reaches the web as `experiment.changed`, so its pages read it again. */
@Injectable()
export class ExperimentWebEvents implements OnModuleInit {
  constructor(private readonly forwarding: WebEventForwarding) {}

  onModuleInit(): void {
    this.forwarding.forward(
      ExperimentChanged,
      ({ projectId, experimentId }): Omit<ExperimentWebEvent, "occurredAt"> => ({
        type: "experiment.changed",
        projectId,
        experimentId,
      }),
    );
  }
}
