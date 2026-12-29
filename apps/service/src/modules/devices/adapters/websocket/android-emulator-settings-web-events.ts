import { Injectable, type OnModuleInit } from "@nestjs/common";
import type { AndroidEmulatorSettingsWebEvent } from "@the-office/contracts";
import { WebEventForwarding } from "../../../../platform/websocket/web-event-forwarding.js";
import { AndroidEmulatorSettingsChanged } from "../../domain/android-emulator-settings.js";

/** A change to the Android emulators' limits reaches the web as `android-emulator-settings.changed`. */
@Injectable()
export class AndroidEmulatorSettingsWebEvents implements OnModuleInit {
  constructor(private readonly forwarding: WebEventForwarding) {}

  onModuleInit(): void {
    this.forwarding.forward(
      AndroidEmulatorSettingsChanged,
      (): Omit<AndroidEmulatorSettingsWebEvent, "occurredAt"> => ({
        type: "android-emulator-settings.changed",
      }),
    );
  }
}
