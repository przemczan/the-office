import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { and, count, desc, eq, gt, lt, or, sql } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import {
  OTHER_SITES,
  REFUSED_SITES_AN_HOUR,
  type RefusedSite,
  type RefusedSiteEntry,
  type SiteRefusals,
} from "../../domain/refused-site.js";
import type { RecordPlace } from "../../domain/tool-create.js";
import { RefusedSitesRepository } from "../../ports/refused-sites-repository.js";
import { shelfToolRefusedSites, shelfToolRuns, shelfTools } from "./shelf-tools.schema.js";

@Injectable()
export class PostgresRefusedSitesRepository extends RefusedSitesRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  refuse(refused: RefusedSite, joinedSince: Date): Promise<boolean> {
    const { toolId, version, openedBy, at } = refused;
    return this.database.transaction(async (transaction) => {
      // Under the tool's row lock, so two refusals at once never both take the last place.
      const [tool] = await transaction
        .select({ id: shelfTools.id })
        .from(shelfTools)
        .where(eq(shelfTools.id, toolId))
        .for("update");
      if (!tool) return false;
      const ofTheHour = and(
        eq(shelfToolRefusedSites.toolId, toolId),
        gt(shelfToolRefusedSites.at, joinedSince),
      );
      const countOn = async (site: string): Promise<boolean> => {
        const [last] = await transaction
          .select({ id: shelfToolRefusedSites.id })
          .from(shelfToolRefusedSites)
          .where(and(ofTheHour, eq(shelfToolRefusedSites.site, site)))
          .orderBy(desc(shelfToolRefusedSites.at))
          .limit(1);
        if (!last) return false;
        await transaction
          .update(shelfToolRefusedSites)
          .set({ version, openedBy, at, times: sql`${shelfToolRefusedSites.times} + 1` })
          .where(eq(shelfToolRefusedSites.id, last.id));
        return true;
      };
      if (await countOn(refused.site)) return false;
      const [listed] = await transaction
        .select({ sites: count() })
        .from(shelfToolRefusedSites)
        .where(ofTheHour);
      const isListed = (listed?.sites ?? 0) < REFUSED_SITES_AN_HOUR;
      if (!isListed && (await countOn(OTHER_SITES))) return false;
      await transaction.insert(shelfToolRefusedSites).values({
        id: randomUUID(),
        toolId,
        site: isListed ? refused.site : OTHER_SITES,
        version,
        openedBy,
        at,
        firstAt: at,
      });
      return true;
    });
  }

  newest(
    toolId: string,
    after: RecordPlace | undefined,
    limit: number,
  ): Promise<readonly RefusedSiteEntry[]> {
    const { id, site, version, openedBy, at, firstAt, times } = shelfToolRefusedSites;
    return this.database
      .select({ id, site, version, openedBy, at, firstAt, times })
      .from(shelfToolRefusedSites)
      .where(
        and(
          eq(shelfToolRefusedSites.toolId, toolId),
          after && or(lt(at, after.at), and(eq(at, after.at), lt(id, after.id))),
        ),
      )
      .orderBy(desc(at), desc(id))
      .limit(limit);
  }

  async refusedSince(toolId: string, since: Date): Promise<readonly SiteRefusals[]> {
    const { rows } = await this.database.execute<{ site: string; times: number }>(sql`
      select site, sum(times)::int as times
      from (
        select ${shelfToolRefusedSites.site} as site, ${shelfToolRefusedSites.times} as times
        from ${shelfToolRefusedSites}
        where ${eq(shelfToolRefusedSites.toolId, toolId)} and ${gt(shelfToolRefusedSites.at, since)}
        union all
        select request ->> 'site', (request ->> 'refused')::int
        from ${shelfToolRuns}, jsonb_array_elements(${shelfToolRuns.requests}) as request
        where ${eq(shelfToolRuns.toolId, toolId)} and ${gt(shelfToolRuns.startedAt, since)}
          and (request ->> 'refused')::int > 0
      ) as refusals
      group by site
      order by times desc, site`);
    return rows;
  }

  async deleteBefore(time: Date): Promise<void> {
    await this.database.delete(shelfToolRefusedSites).where(lt(shelfToolRefusedSites.at, time));
  }
}
