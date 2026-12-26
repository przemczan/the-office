import { randomUUID } from "node:crypto";
import { Injectable, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { officeDayBounds, officeDayOf } from "../../../platform/office-day.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { storableText } from "../domain/background-run.js";
import { ShelfToolNotified, ShelfToolRecordChanged } from "../domain/shelf-tool-events.js";
import type { ShelfTool, UserMention } from "../domain/shelf-tool.js";
import { accessOfCall, FILES_ACCESS } from "../domain/tool-access.js";
import { ToolCallRefused } from "../domain/tool-call.js";
import { oldestRefusalKept } from "../domain/tool-create.js";
import {
  NOTIFICATIONS_A_DAY,
  notificationText,
  refuseBadAddress,
  type NotificationOpens,
  type ToolTellingCall,
} from "../domain/tool-notification.js";
import { ToolNotificationsRepository } from "../ports/tool-notifications-repository.js";

export const OLD_NOTIFICATIONS_SWEEP = "delete old Notifications from the tools' records";

/** What tools tell every user (spec §2.19.1, "Notifications"), each kept in the tool's record. */
@Injectable()
export class ToolNotifications implements OnModuleInit {
  constructor(
    private readonly repository: ToolNotificationsRepository,
    private readonly events: EventBus,
    private readonly schedule: Schedule,
  ) {}

  onModuleInit(): void {
    this.schedule.daily(OLD_NOTIFICATIONS_SWEEP, () =>
      this.repository.deleteBefore(oldestRefusalKept(this.schedule.now())),
    );
  }

  /**
   * Sends one for a tool that may. Whether the record or the file it opens is there isn't said, so a
   * tool learns nothing by it.
   */
  async send(
    tool: ShelfTool,
    { version, openedBy }: { readonly version: number; readonly openedBy: UserMention | null },
    { text: given, opens }: Extract<ToolTellingCall, { readonly call: "notify" }>,
  ): Promise<void> {
    const text = storableText(notificationText(given));
    refuseUnlessItMayOpen(tool, opens);
    const { id: toolId, name, icon, colour } = tool;
    const id = randomUUID();
    const at = this.schedule.now();
    const sent = await this.repository.addWithin(
      { most: NOTIFICATIONS_A_DAY, since: startOfOfficeDay(at) },
      { id, toolId, version, openedBy, text, opens, at },
    );
    if (!sent) {
      throw new ToolCallRefused(
        "limit",
        `This tool sent its ${NOTIFICATIONS_A_DAY} Notifications for today.`,
      );
    }
    await this.events.publish(
      new ShelfToolNotified({ id: toolId, name, icon, colour }, id, text, opens),
    );
    await this.events.publish(new ShelfToolRecordChanged(toolId));
  }
}

function refuseUnlessItMayOpen({ access }: ShelfTool, opens: NotificationOpens): void {
  if (opens.kind === "address") refuseBadAddress(opens.address);
  if (opens.kind === "file" && access[FILES_ACCESS] === undefined) {
    throw new ToolCallRefused(
      "not-allowed",
      `This tool may not ${accessOfCall("files.read").mayNot}.`,
    );
  }
}

function startOfOfficeDay(at: Date): Date {
  const bounds = officeDayBounds(officeDayOf(at));
  if (!bounds) throw new Error("The day of a time is always an office day.");
  return bounds.start;
}
