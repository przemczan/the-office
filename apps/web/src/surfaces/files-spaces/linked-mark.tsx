import { useQuery } from "@tanstack/react-query";
import { Badge, Icon, Popover } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { filesSpaceQueries } from "../../api/files.ts";
import {
  LINK_PLACE_AS,
  LINK_PLACE_ICONS,
  linkedMarkLabel,
  linkPlaceTitle,
  PAGE_CANT_BE_READ,
  READING,
} from "./files-spaces-words.ts";
import { RecordLink } from "./record-link.tsx";

/**
 * A row's linked mark (spec screens/files-spaces.md, "Listing"; 4.1 "Marks and their words"): a link
 * icon with the number of places linking it, whose press opens a popover listing them, each a link.
 * The places are read once it opens.
 */
export function LinkedMark({
  filesSpaceId,
  entryId,
  places,
}: {
  readonly filesSpaceId: string;
  readonly entryId: string;
  readonly places: number;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const linked = useQuery({
    ...filesSpaceQueries.linkedFrom(filesSpaceId, entryId),
    enabled: open,
  });
  const words = linkedMarkLabel(places);
  return (
    <Popover
      label={words}
      tooltip={words}
      triggerClassName="plain-mark files-linked-mark"
      open={open}
      onOpenChange={setOpen}
      trigger={
        <>
          <Icon name="link" size={14} />
          {places}
        </>
      }
    >
      <p className="popover-head">
        <Icon name="link" size={13} />
        {linkedMarkLabel(linked.data?.total ?? places)}
      </p>
      {linked.isPending && <p className="popover-sub">{READING}</p>}
      {linked.error !== null && <p className="popover-sub">{PAGE_CANT_BE_READ}</p>}
      {linked.data !== undefined && (
        <ul className="files-linked-places">
          {linked.data.places.map((place) => (
            <li key={`${place.kind}:${place.id}:${place.as}`}>
              <Icon name={LINK_PLACE_ICONS[place.kind]} size={14} />
              <RecordLink kind={place.kind} id={place.id}>
                {linkPlaceTitle(place)}
              </RecordLink>
              <Badge size="sm">{LINK_PLACE_AS[place.as]}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Popover>
  );
}
