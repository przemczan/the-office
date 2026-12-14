import { useMutation, useQuery } from "@tanstack/react-query";
import type { Idea, Roadmap, RoadmapItem } from "@the-office/contracts";
import { Button, Dialog, Icon, IconButton, type MenuItem } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { takeOutOfRoadmap } from "../../api/roadmaps.ts";
import { ideaQueries } from "../../api/work.ts";
import { FloatingMenu } from "../../shell/floating-menu.tsx";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { useToast } from "../../shell/toasts.tsx";
import { useIdeaShapingActions } from "./idea-actions.tsx";
import { useRoadmapAnswer } from "./roadmap-parts.tsx";
import {
  isNewItem,
  ITEM_NOT_REMOVED,
  removeItemTitle,
  removeItemWords,
  takenOutToast,
} from "./roadmap-words.ts";

/**
 * An item's More menu, on its Diagram node or its row on a phone (spec screens/roadmaps.md,
 * "Item menu"): a new Idea's shaping actions, as on its card on Ideas, then Remove from the Roadmap,
 * which asks first. The caller leaves it out while the Roadmap is archived.
 */
export function RoadmapItemMenu({
  item,
  roadmap,
  className,
}: {
  readonly item: RoadmapItem;
  readonly roadmap: Roadmap;
  readonly className: string;
}): ReactNode {
  const newIdea = item.kind === "idea" && isNewItem(item);
  const idea = useQuery({ ...ideaQueries.list(), enabled: newIdea }).data?.find(
    ({ id }) => id === item.id,
  );
  // Held here, so the menu stays open while the Idea is read and its actions join it.
  const [open, setOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const menu: ItemMenuProps = { item, roadmap, className, open, setOpen, removing, setRemoving };
  return newIdea && idea?.state === "new" ? (
    <NewIdeaItemMenu idea={idea} {...menu} />
  ) : (
    <ItemMenu {...menu} />
  );
}

interface ItemMenuProps {
  readonly item: RoadmapItem;
  readonly roadmap: Roadmap;
  readonly className: string;
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly removing: boolean;
  readonly setRemoving: (removing: boolean) => void;
  readonly ideaItems?: readonly MenuItem[];
}

/** A new Idea's menu: its shaping actions with their window, then the item's own. */
function NewIdeaItemMenu({ idea, ...menu }: ItemMenuProps & { readonly idea: Idea }): ReactNode {
  const { menuItems, dialog } = useIdeaShapingActions(idea);
  return (
    <>
      <ItemMenu {...menu} ideaItems={menuItems} />
      {dialog}
    </>
  );
}

function ItemMenu({
  item,
  roadmap,
  className,
  open,
  setOpen,
  removing,
  setRemoving,
  ideaItems = [],
}: ItemMenuProps): ReactNode {
  const items: MenuItem[] = [
    ...ideaItems,
    ...(ideaItems.length > 0 ? [{ divider: true } as const] : []),
    {
      icon: <Icon name="x" size={14} />,
      label: "Remove from the Roadmap",
      danger: true,
      onSelect: () => setRemoving(true),
    },
  ];
  return (
    <span className={className}>
      {/* On the body, so the Diagram's sideways scroller doesn't clip it. */}
      <FloatingMenu
        open={open}
        onOpenChange={setOpen}
        align="end"
        width={260}
        trigger={
          <IconButton
            size="xs"
            icon={<Icon name="ellipsis" size={14} />}
            label={`More for ${item.name}`}
          />
        }
        items={items}
      />
      {removing && (
        <RemoveItemWindow item={item} roadmap={roadmap} onClose={() => setRemoving(false)} />
      )}
    </span>
  );
}

/** "Remove <name> from the Roadmap?": takes the item out once confirmed; a refusal shows inside. */
function RemoveItemWindow({
  item,
  roadmap,
  onClose,
}: {
  readonly item: RoadmapItem;
  readonly roadmap: Roadmap;
  readonly onClose: () => void;
}): ReactNode {
  const showToast = useToast();
  const answered = useRoadmapAnswer();
  const removing = useMutation({
    mutationFn: () => takeOutOfRoadmap(item.id),
    onSuccess: async (changed) => {
      showToast(takenOutToast(item.name, changed.name));
      onClose();
      await answered(changed);
    },
  });
  return (
    <Dialog
      size="small"
      title={removeItemTitle(item.name)}
      onClose={onClose}
      actions={
        <Button variant="danger" loading={removing.isPending} onClick={() => removing.mutate()}>
          Remove
        </Button>
      }
    >
      <div className="dialog-stack">
        {removing.error && <RefusalAlert title={ITEM_NOT_REMOVED} error={removing.error} />}
        <p className="dialog-text">{removeItemWords(item.name, roadmap.name)}</p>
      </div>
    </Dialog>
  );
}
