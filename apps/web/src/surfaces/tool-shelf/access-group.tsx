import type { ShelfToolAccess } from "@the-office/contracts";
import { Badge, Card, FoldButton, usePhone } from "@the-office/ui";
import type { ReactNode } from "react";
import { settingCountWords } from "./access-groups.ts";
import { rowsWithNothingPicked } from "./own-choice.ts";

/** One group of the Access tab, a card, which a phone folds under its head. */
export function AccessGroup({
  title,
  rows = [],
  also,
  unfolded,
  onFold,
  children,
}: {
  readonly title: string;
  /** What it asks for in this group, which its head counts. */
  readonly rows?: readonly ShelfToolAccess[];
  /** What its head counts beside the rows, such as "2 sites". */
  readonly also?: string | undefined;
  /** Whether a phone shows what is in it; a wider window always does. */
  readonly unfolded: boolean;
  readonly onFold: () => void;
  readonly children: ReactNode;
}): ReactNode {
  const phone = usePhone();
  const toPick = rowsWithNothingPicked(rows).length;
  const counts = [settingCountWords(rows), also].filter(Boolean).join(", ");
  const name = (
    <span className="tool-access-group-name">
      {title}
      {counts && <small> · {counts}</small>}
    </span>
  );
  return (
    <section className="tool-access-group">
      <Card
        title={
          phone ? (
            <FoldButton unfolded={unfolded} onClick={onFold}>
              {name}
              {toPick > 0 && <Badge tone="warning">{toPick} to pick</Badge>}
            </FoldButton>
          ) : (
            name
          )
        }
        bodyStyle={phone && !unfolded ? { display: "none" } : undefined}
      >
        <div className="tool-card-parts">{children}</div>
      </Card>
    </section>
  );
}
