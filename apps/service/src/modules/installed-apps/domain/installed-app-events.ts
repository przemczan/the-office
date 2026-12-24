import { DomainEvent } from "../../../platform/events/domain-event.js";

/** An Installed app was added, changed, read or removed. */
export class InstalledAppChanged extends DomainEvent {
  constructor(
    readonly installedAppId: string,
    readonly projectId: string,
  ) {
    super();
  }
}
