import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { DrawnPartsSettingChanged } from "../domain/conversation-events.js";
import { ConversationsSettings } from "../ports/conversations-settings.js";

/**
 * Whether people may answer with drawn parts in chats (spec §2.4.4), read as each chat message is
 * answered, so a switch applies from the next one.
 */
@Injectable()
export class DrawnPartsSettingService {
  constructor(
    private readonly settings: ConversationsSettings,
    private readonly events: EventBus,
  ) {}

  isOn(): Promise<boolean> {
    return this.settings.drawnParts();
  }

  async change(drawnParts: boolean): Promise<void> {
    await this.settings.changeDrawnParts(drawnParts);
    await this.events.publish(new DrawnPartsSettingChanged(drawnParts));
  }
}
