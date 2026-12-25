import type { QueryClient } from "@tanstack/react-query";
import type { Role } from "@the-office/contracts";
import { act } from "react";
import { dutyQueries, roleQueries } from "../api/people.ts";
import { aDuty } from "./duties.fixtures.ts";

/** Nina hired as Ops, with Looks after Servers and Installed apps held by `roleKey` or nobody. */
export function serversLookedAfterBy(
  queryClient: QueryClient,
  roleKey: "ops" | null,
  chat = true,
): void {
  // Set, not answered: the page reads less than a whole Role.
  const nina = { key: "ops", letGoAt: null, card: { name: "Nina", capabilities: { chat } } };
  act(() => {
    queryClient.setQueryData(roleQueries.list().queryKey, [nina as unknown as Role]);
    queryClient.setQueryData(dutyQueries.list().queryKey, [aDuty("looks-after-servers", roleKey)]);
  });
}
