import { Injectable } from "@nestjs/common";
import type { BriefAndroidEmulatorSource } from "../ports/brief-android-emulators.js";

/**
 * Whether a Stage's Brief says an Android emulator can be started, given by Devices as The Office
 * starts through the composition root: Devices reads sessions' people through Conversations, so
 * Conversations can't ask it directly (the module template's registry). With none registered, the
 * Brief has no such part.
 */
@Injectable()
export class BriefAndroidEmulatorRegistry {
  private registered: BriefAndroidEmulatorSource | undefined;

  register(source: BriefAndroidEmulatorSource): void {
    this.registered = source;
  }

  async couldStartFor(taskId: string): Promise<boolean> {
    return (await this.registered?.couldStartFor(taskId)) ?? false;
  }
}
