import type { QueryClient } from "@tanstack/react-query";
import { PAGE_RESULT_SCHEMAS, pageRequestSchema, type PageRequest } from "@the-office/contracts";
import { readAppState } from "./app-state.ts";
import { consoleBuffer } from "./console-buffer.ts";
import { networkLog } from "./network-log.ts";
import { samplePagePerformance } from "./page-performance.ts";
import { readPage } from "./read-page.ts";

/**
 * Answers one request of the service with the page's own collector for its kind. Throws the words
 * an Agent reads when the page can't answer, as for an unknown kind or a result its contract
 * doesn't accept.
 */
export async function collectPageResult(
  rawRequest: unknown,
  queryClient: QueryClient,
): Promise<unknown> {
  const parsed = pageRequestSchema.safeParse(rawRequest);
  if (!parsed.success) throw new Error("This page doesn't know that kind of request.");
  const request: PageRequest = parsed.data;
  const result = await collect(request, queryClient);
  const checked = PAGE_RESULT_SCHEMAS[request.kind].safeParse(result);
  if (!checked.success)
    throw new Error(`The page's ${request.kind} answer isn't in the agreed shape.`);
  return checked.data;
}

function collect(request: PageRequest, queryClient: QueryClient): unknown {
  switch (request.kind) {
    case "read-page":
      return readPage(request.params);
    case "read-console":
      return consoleBuffer.read(request.params);
    case "read-network":
      return networkLog.read(request.params);
    case "page-performance":
      return samplePagePerformance(request.params.seconds);
    case "read-app-state":
      return readAppState(queryClient, request.params);
  }
}
