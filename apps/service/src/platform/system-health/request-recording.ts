import type { NextFunction, Request, RequestHandler, Response } from "express";
import { startCountingQueries } from "../database/query-count.js";

/** Where the requests' durations and query counts go: the System health recorder. */
export interface RequestRecords {
  recordRequest(method: string, template: string | null, durationMs: number, queries: number): void;
}

/**
 * Records each request's duration once its response finishes, by its method and the route
 * template that answered it (`req.baseUrl` + `req.route.path`, such as `/api/tasks/:id`), never
 * the address asked for; a request no route answered is recorded with none, "Unmatched". Put it
 * first, so the duration covers every middleware after it. With it goes how many database queries
 * the request had made by then (`startCountingQueries`); work it leaves running counts no more.
 */
export function recordRequests(records: RequestRecords): RequestHandler {
  return (request: Request, response: Response, next: NextFunction) => {
    const startedAt = performance.now();
    startCountingQueries((count) => {
      response.once("finish", () => {
        records.recordRequest(
          request.method,
          routeTemplateOf(request),
          performance.now() - startedAt,
          count.queries,
        );
      });
      next();
    });
  };
}

function routeTemplateOf(request: Request): string | null {
  // Express types `route` as any; it is set only once a route matched.
  const route: unknown = request.route;
  if (typeof route !== "object" || route === null || !("path" in route)) return null;
  const { path } = route;
  if (typeof path !== "string" || isNestNotFoundRoute(request.baseUrl, path)) return null;
  return `${request.baseUrl}${path}`;
}

/**
 * Nest answers a path under the global prefix that no route takes with a route of its own: `*path`
 * on a router mounted at the prefix. Its own routes are on the app's router, with no base.
 */
function isNestNotFoundRoute(baseUrl: string, path: string): boolean {
  return baseUrl !== "" && path === "*path";
}
