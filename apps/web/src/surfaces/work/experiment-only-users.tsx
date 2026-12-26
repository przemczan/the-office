import { Icon } from "@the-office/ui";
import type { ReactNode } from "react";

/** The lock beside what is shown to users alone, which also sits inside `data-private`. */
export function OnlyUsers({ words }: { readonly words: string }): ReactNode {
  return (
    <span className="experiment-private">
      <Icon name="lock" size={12} />
      {words}
    </span>
  );
}
