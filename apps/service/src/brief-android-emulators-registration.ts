import { Injectable, type OnModuleInit } from "@nestjs/common";
import { BriefAndroidEmulatorRegistry } from "./modules/conversations/index.js";
import { TaskEmulators } from "./modules/devices/index.js";

/**
 * Tells a Stage's Brief whether the Task could have an Android emulator, as Devices reads it (spec
 * §2.13.1, "The Agent's tools"). The composition root fills Conversations' own registry, as Devices
 * reads who is in a session through Conversations.
 */
@Injectable()
export class BriefAndroidEmulatorsRegistration implements OnModuleInit {
  constructor(
    private readonly registry: BriefAndroidEmulatorRegistry,
    private readonly emulators: TaskEmulators,
  ) {}

  onModuleInit(): void {
    this.registry.register({ couldStartFor: (taskId) => this.emulators.couldStartFor(taskId) });
  }
}
