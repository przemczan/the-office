import { useQuery } from "@tanstack/react-query";
import type { ShelfTool } from "@the-office/contracts";
import { ApiError } from "../api/api-client.ts";
import { shelfToolQueries } from "../api/shelf-tools.ts";

/**
 * A Shelf tool as the shelf holds it now, or undefined until it is read and once it has left the
 * shelf, when the query would go on giving the tool it read before.
 */
export function useToolOnShelf(toolId: string): ShelfTool | undefined {
  const { data, error } = useQuery(shelfToolQueries.one(toolId));
  return error instanceof ApiError && error.status === 404 ? undefined : data;
}
