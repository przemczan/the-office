import { Body, Controller, Get, Inject, Param, Post } from "@nestjs/common";
import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startTestApplication, type TestApplication } from "../../../test/test-application.js";
import { DATABASE } from "../database/database.js";
import { DATABASE_POOL } from "../database/database-pool.js";
import { queriesOfRequest } from "./system-health.fixtures.js";
import { SystemHealthModule } from "./system-health.module.js";
import { SystemHealthRecorder } from "./system-health-recorder.js";

@Controller("probes")
class ProbesController {
  @Get(":id")
  probe(@Param("id") id: string): { id: string } {
    return { id };
  }

  @Post(":id/answers")
  answer(): { answered: true } {
    return { answered: true };
  }
}

/** Settled once the work a request left running has made its queries. */
let leftRunning: Promise<unknown> = Promise.resolve();

@Controller("queries")
class QueriesController {
  constructor(@Inject(DATABASE) private readonly database: NodePgDatabase) {}

  @Get("in-a-transaction")
  async inATransaction(): Promise<void> {
    await this.database.transaction(async (transaction) => {
      await transaction.execute(sql`select pg_sleep(0.01)`);
    });
  }

  @Get("left-running")
  async leavesWorkRunning(): Promise<void> {
    await this.database.execute(sql`select 1`);
    leftRunning = new Promise((resolve) => setTimeout(resolve, 100)).then(() =>
      this.database.execute(sql`select 2`),
    );
  }

  @Get("made/:count")
  async make(@Param("count") count: string): Promise<void> {
    await this.makeEach(Number(count));
  }

  @Post("made")
  async makeAsked(@Body() body: { readonly count: number }): Promise<void> {
    await this.makeEach(body.count);
  }

  private async makeEach(count: number): Promise<void> {
    await Promise.all(
      Array.from({ length: count }, () => this.database.execute(sql`select pg_sleep(0.005)`)),
    );
  }
}

let served: TestApplication | undefined;

afterEach(async () => {
  await served?.app.close();
  served = undefined;
});

describe("recordRequests", () => {
  it("records each request by its method and route template under /api, never its address; no route is Unmatched", async () => {
    served = await startTestApplication({
      imports: [SystemHealthModule],
      controllers: [ProbesController],
    });
    const { url, app } = served;

    await fetch(`${url}/api/probes/42`);
    await fetch(`${url}/api/probes/43?secret=yes`);
    await fetch(`${url}/api/probes/42/answers`, { method: "POST" });
    expect((await fetch(`${url}/api/nowhere/7`)).status).toBe(404);

    // A response finishes on the server just after the client reads it.
    await vi.waitFor(() => {
      const routes = app.get(SystemHealthRecorder).lastHour().slowestRoutes;
      expect(routes.map(({ route, count }) => ({ route, count }))).toEqual(
        expect.arrayContaining([
          { route: { method: "GET", template: "/api/probes/:id" }, count: 2 },
          { route: { method: "POST", template: "/api/probes/:id/answers" }, count: 1 },
          { route: null, count: 1 },
        ]),
      );
      expect(routes).toHaveLength(3);
    });
  });

  it("counts each request's own queries: none, a body's, a transaction's, and not those after its response", async () => {
    served = await startTestApplication({
      database: true,
      imports: [SystemHealthModule],
      controllers: [QueriesController],
    });
    const { url, app } = served;
    const recorder = app.get(SystemHealthRecorder);
    const queriesOf = (method: string, template: string, path: string, body?: unknown) =>
      queriesOfRequest(recorder, method, `/api/queries/${template}`, () =>
        fetch(`${url}/api/queries/${path}`, {
          method,
          ...(body !== undefined && {
            body: JSON.stringify(body),
            headers: { "content-type": "application/json" },
          }),
        }),
      );

    expect(await queriesOf("GET", "made/:count", "made/0")).toBe(0);
    expect(await queriesOf("GET", "made/:count", "made/3")).toBe(3);
    // Reading the body keeps the request's count.
    expect(await queriesOf("POST", "made", "made", { count: 2 })).toBe(2);
    expect(await queriesOf("GET", "in-a-transaction", "in-a-transaction")).toBe(3);
    expect(await queriesOf("GET", "left-running", "left-running")).toBe(1);
    await leftRunning;
    expect(
      recorder
        .lastHour()
        .slowestRoutes.find(({ route }) => route?.template === "/api/queries/left-running"),
    ).toMatchObject({ count: 1, queriesPerRequest: 1 });
  });

  it("counts each request's own queries while many share a pool with no connection left", async () => {
    served = await startTestApplication({
      database: true,
      imports: [SystemHealthModule],
      controllers: [QueriesController],
    });
    const { url, app } = served;
    const recorder = app.get(SystemHealthRecorder);
    const inATransaction: number[] = [];
    const made: number[] = [];
    let mostWaiting = 0;
    recorder.onRequest((_method, template, _durationMs, queries) => {
      mostWaiting = Math.max(mostWaiting, app.get<Pool>(DATABASE_POOL).waitingCount);
      (template?.endsWith("in-a-transaction") ? inATransaction : made).push(queries);
    });

    await Promise.all(
      Array.from({ length: 40 }, (_, index) =>
        fetch(`${url}/api/queries/${index % 2 === 0 ? "in-a-transaction" : "made/7"}`),
      ),
    );

    await vi.waitFor(() => {
      expect(inATransaction).toEqual(Array.from({ length: 20 }, () => 3));
      expect(made).toEqual(Array.from({ length: 20 }, () => 7));
    });
    expect(mostWaiting).toBeGreaterThan(0);
  });
});
