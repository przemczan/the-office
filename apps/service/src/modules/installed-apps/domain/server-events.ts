import { DomainEvent } from "../../../platform/events/domain-event.js";

/** A user added a Server; its first connection test ran. */
export class ServerAdded extends DomainEvent {
  constructor(readonly serverId: string) {
    super();
  }
}

/** A Server's name, address, port or host key changed, or a connection test of it ended. */
export class ServerChanged extends DomainEvent {
  constructor(readonly serverId: string) {
    super();
  }
}

export class ServerRemoved extends DomainEvent {
  constructor(readonly serverId: string) {
    super();
  }
}
