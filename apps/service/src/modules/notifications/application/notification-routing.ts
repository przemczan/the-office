import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { RoutingChanged } from "../domain/notification-events.js";
import {
  withChannelSet,
  isToolMuted,
  toolMessageKind,
  withLevelReset,
  withToolMuted,
  type Channel,
  type Routing,
} from "../domain/notification-kinds.js";
import type { NamedTool } from "../domain/notification.js";
import { NotificationRoutingRepository } from "../ports/notification-routing-repository.js";
import { ToolsOnShelf } from "../ports/tools-on-shelf.js";

export class NotAToolOnShelf extends Error {
  constructor(toolId: string) {
    super(`There is no tool "${toolId}" on the shelf.`);
  }
}

/** What goes where: each user's kinds × channels grid in Account › Notifications (spec §2.7). */
@Injectable()
export class NotificationRouting {
  constructor(
    private readonly repository: NotificationRoutingRepository,
    private readonly tools: ToolsOnShelf,
    private readonly events: EventBus,
  ) {}

  read(userId: string): Promise<Routing> {
    return this.repository.read(userId);
  }

  /** Sets a channel on or off at a level of the kinds tree, for every kind below it. */
  setChannel(userId: string, level: string, channel: Channel, on: boolean): Promise<Routing> {
    return this.change(userId, (routing) => withChannelSet(routing, level, channel, on));
  }

  /** Gives a kind back to its group: each channel inherits again. */
  reset(userId: string, level: string): Promise<Routing> {
    return this.change(userId, (routing) => withLevelReset(routing, level));
  }

  /** The tools on the shelf the user muted, by name. */
  async mutedTools(userId: string): Promise<readonly NamedTool[]> {
    return this.mutedBy(await this.repository.read(userId));
  }

  /** Mutes a tool on the shelf for the user alone, answering all they muted. */
  async muteTool(userId: string, toolId: string): Promise<readonly NamedTool[]> {
    await this.refuseUnlessOnShelf(toolId);
    return this.mutedBy(await this.change(userId, (routing) => withToolMuted(routing, toolId)));
  }

  /** What the tool tells goes where the user's group of all tools does again. */
  async unmuteTool(userId: string, toolId: string): Promise<readonly NamedTool[]> {
    await this.refuseUnlessOnShelf(toolId);
    return this.mutedBy(await this.reset(userId, toolMessageKind(toolId)));
  }

  private async mutedBy(routing: Routing): Promise<readonly NamedTool[]> {
    return (await this.tools.onShelf()).filter(({ id }) => isToolMuted(routing, id));
  }

  private async refuseUnlessOnShelf(toolId: string): Promise<void> {
    const onShelf = await this.tools.onShelf();
    if (!onShelf.some(({ id }) => id === toolId)) throw new NotAToolOnShelf(toolId);
  }

  private async change(userId: string, change: (routing: Routing) => Routing): Promise<Routing> {
    const routing = await this.repository.update(userId, change);
    await this.events.publish(new RoutingChanged(userId, routing));
    return routing;
  }
}
