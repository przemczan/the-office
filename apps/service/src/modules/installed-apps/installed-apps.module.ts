import { Module } from "@nestjs/common";
import { ServersController } from "./adapters/http/servers.controller.js";
import { PostgresServerRepository } from "./adapters/postgres/postgres-server-repository.js";
import { SshServerConnections } from "./adapters/ssh/ssh-server-connections.js";
import { ServerWebEvents } from "./adapters/websocket/server-web-events.js";
import { Servers } from "./application/servers.js";
import { ServerConnections } from "./ports/server-connections.js";
import { ServerRepository } from "./ports/server-repository.js";

@Module({
  controllers: [ServersController],
  providers: [
    { provide: ServerRepository, useClass: PostgresServerRepository },
    { provide: ServerConnections, useClass: SshServerConnections },
    Servers,
    ServerWebEvents,
  ],
})
export class InstalledAppsModule {}
