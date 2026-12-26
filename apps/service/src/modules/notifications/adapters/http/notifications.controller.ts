import { Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from "@nestjs/common";
import type { Notification as NotificationResponse } from "@the-office/contracts";
import { SignedIn } from "../../../../platform/http/signed-in-requests.js";
import { NotificationService } from "../../application/notification-service.js";
import { toNotificationResponse } from "./notification-responses.js";

@Controller("notifications")
export class NotificationsController {
  constructor(private readonly notifications: NotificationService) {}

  /**
   * The Notifications not yet cleared that the requester sees, oldest first, on their channels;
   * raised and cleared ones come as events.
   */
  @Get()
  async listOpen(@SignedIn() { userId }: SignedIn): Promise<NotificationResponse[]> {
    return (await this.notifications.listOpen(userId)).map(toNotificationResponse);
  }

  /**
   * The user opened what a tool told them, which handles it for everyone. Any other Notification is
   * handled by the thing it points at, so this leaves it, as it does one handled already.
   */
  @Post(":id/opened")
  @HttpCode(HttpStatus.NO_CONTENT)
  async opened(@Param("id", ParseUUIDPipe) notificationId: string): Promise<void> {
    await this.notifications.toolMessageOpened(notificationId);
  }
}
