import { useQuery } from "@tanstack/react-query";
import { CheckboxList } from "@the-office/ui";
import type { ReactNode } from "react";
import { roleQueries } from "../../api/people.ts";
import { shelfToolQueries } from "../../api/shelf-tools.ts";
import { PersonAvatar } from "../../shell/person-avatar.tsx";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";

/** Picking the people a tool may ask (spec screens/tool-shelf.md, "Picking people"). */
export function PeoplePicker({
  value,
  disabled = false,
  onChange,
}: {
  readonly value: readonly string[];
  readonly disabled?: boolean;
  readonly onChange: (picked: readonly string[]) => void;
}): ReactNode {
  const { data, error } = useQuery(shelfToolQueries.people());
  const { data: roles } = useQuery(roleQueries.list());
  if (error && !data) return <RefusalAlert title="The people can't be read" error={error} />;
  if (!data) return null;
  if (data.people.length === 0) {
    return (
      <p className="dialog-text">
        Nobody can be asked yet. Chat is turned on in a person's Role card.
      </p>
    );
  }
  const { people } = data;
  // Picked before and not to be asked now: they aren't listed, and stay picked.
  const unlisted = value.filter((picked) => !people.some(({ roleKey }) => roleKey === picked));
  return (
    <div className="dialog-stack">
      <p className="dialog-text">
        They answer with their own Office tools and Authority. Someone you hire later isn't picked
        by itself.
      </p>
      <div className="tool-pick-list">
        <CheckboxList
          label="People"
          disabled={disabled}
          options={people.map(({ roleKey, name }) => ({
            value: roleKey,
            label: (
              <span className="tool-pick-person">
                <span aria-hidden="true">
                  <PersonAvatar roleKey={roleKey} name={name} size="sm" />
                </span>
                <span>{name}</span>
                <small>{roles?.find(({ key }) => key === roleKey)?.card.title}</small>
              </span>
            ),
          }))}
          values={value}
          onChange={(listed) => onChange([...unlisted, ...listed])}
        />
      </div>
    </div>
  );
}
