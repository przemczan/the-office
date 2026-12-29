import { Injectable, type OnModuleInit } from "@nestjs/common";
import type { RunEnvironmentWebEvent, SharedCacheWebEvent } from "@the-office/contracts";
import { WebEventForwarding } from "../../../../platform/websocket/web-event-forwarding.js";
import { ProjectSharedCacheChanged } from "../../../projects/index.js";
import {
  RunEnvironmentSettingsChanged,
  RunEnvironmentStarted,
  RunEnvironmentStopped,
  SharedCacheChanged,
} from "../../domain/run-environment-events.js";

type WebEventOf<Type extends RunEnvironmentWebEvent["type"]> = Omit<
  Extract<RunEnvironmentWebEvent, { type: Type }>,
  "occurredAt"
>;

/** A run environment started or stopped: Settings › Office limits reads the number in use again. */
const inUseChanged = (): WebEventOf<"run-environment.in-use-changed"> => ({
  type: "run-environment.in-use-changed",
});

/** A Project's Shared cache, its fill or its setting changed: its Project page reads it again. */
const sharedCacheChanged = ({
  projectId,
}: SharedCacheChanged | ProjectSharedCacheChanged): Omit<SharedCacheWebEvent, "occurredAt"> => ({
  type: "shared-cache.changed",
  projectId,
});

/**
 * A change to the run environments' Office limits, and a run environment's start or stop, reach
 * the web, so Settings › Office limits reads the limits and the number in use again; so does a
 * change to a Project's Shared cache.
 */
@Injectable()
export class RunEnvironmentWebEvents implements OnModuleInit {
  constructor(private readonly forwarding: WebEventForwarding) {}

  onModuleInit(): void {
    this.forwarding.forward(
      RunEnvironmentSettingsChanged,
      (): WebEventOf<"run-environment-settings.changed"> => ({
        type: "run-environment-settings.changed",
      }),
    );
    this.forwarding.forward(RunEnvironmentStarted, inUseChanged);
    this.forwarding.forward(RunEnvironmentStopped, inUseChanged);
    this.forwarding.forward(SharedCacheChanged, sharedCacheChanged);
    this.forwarding.forward(ProjectSharedCacheChanged, sharedCacheChanged);
  }
}
