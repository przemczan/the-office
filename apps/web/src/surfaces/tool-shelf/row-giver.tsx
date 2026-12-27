import type { Role, ShelfToolAccess } from "@the-office/contracts";
import { Icon, PlainMark } from "@the-office/ui";
import type { ReactNode } from "react";
import { dayOf } from "../../shell/time.ts";
import { giverName, giverWords } from "./record-words.ts";

type RowGiver = NonNullable<ShelfToolAccess["givenBy"]>;

interface RowGiverProps {
  readonly giver: RowGiver;
  readonly roles: readonly Role[] | undefined;
}

/** The info mark beside a row's title, which says who gave the access last, and when. */
export function RowGiverMark({ giver, roles }: RowGiverProps): ReactNode {
  return (
    <PlainMark
      words={`Given by ${giverName(giver, roles)} on ${dayOf(giver.at)}`}
      className="tool-access-giver"
    >
      <Icon name="info" size={13} />
    </PlainMark>
  );
}

/** The line in a row a person gave, so what no user allowed by hand stands out. */
export function GivenByPerson({ giver, roles }: RowGiverProps): ReactNode {
  return giver.roleKey === null ? null : <p>Given by {giverWords(giver, roles)}.</p>;
}
