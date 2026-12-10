import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

/**
 * A record a Files space names, as a link to its page: a Task, an Initiative or an Idea. A Thread
 * or a chat is named alone: its address needs whose Thread it is, which the Files space doesn't say.
 */
export function RecordLink({
  kind,
  id,
  children,
}: {
  readonly kind: "task" | "initiative" | "idea" | "thread" | "chat";
  readonly id: string;
  readonly children: ReactNode;
}): ReactNode {
  switch (kind) {
    case "task":
      return (
        <Link to="/tasks/$taskId" params={{ taskId: id }}>
          {children}
        </Link>
      );
    case "initiative":
      return (
        <Link to="/work/initiatives/$initiativeId" params={{ initiativeId: id }}>
          {children}
        </Link>
      );
    case "idea":
      return (
        <Link to="/work/ideas" search={{ idea: id }}>
          {children}
        </Link>
      );
    case "thread":
    case "chat":
      return <span>{children}</span>;
  }
}
