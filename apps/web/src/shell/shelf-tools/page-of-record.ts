import type { ShelfToolOpenedRecord } from "@the-office/contracts";

/** The page of a record a tool opens, from its page or by its Notification. */
export function pageOfRecord({ kind, id }: ShelfToolOpenedRecord) {
  switch (kind) {
    case "task":
      return { to: "/tasks/$taskId", params: { taskId: id } } as const;
    case "initiative":
      return { to: "/work/initiatives/$initiativeId", params: { initiativeId: id } } as const;
    case "idea":
      return { to: "/work/ideas", search: { idea: id } } as const;
  }
}
