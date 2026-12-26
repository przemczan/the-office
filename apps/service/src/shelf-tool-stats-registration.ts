import { Injectable, type OnModuleInit } from "@nestjs/common";
import { OfficeStatsRegistry, TelemetryOfficeStats } from "./modules/shelf-tools/index.js";
import { BasicStats, FullStats } from "./modules/telemetry/index.js";

/**
 * Gives the Tool shelf the figures its tools read of Stats (spec §2.19, "The access list"). The
 * composition root fills the shelf's own registry, as Telemetry reads Notifications, which reads
 * the shelf.
 */
@Injectable()
export class ShelfToolStatsRegistration implements OnModuleInit {
  constructor(
    private readonly registry: OfficeStatsRegistry,
    private readonly basic: BasicStats,
    private readonly full: FullStats,
  ) {}

  onModuleInit(): void {
    this.registry.register(new TelemetryOfficeStats(this.basic, this.full));
  }
}
