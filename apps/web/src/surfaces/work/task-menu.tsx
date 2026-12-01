import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TASK_KINDS, type Priority, type TaskKind, type TaskSummary } from "@the-office/contracts";
import { Icon, IconButton, type MenuItem } from "@the-office/ui";
import { Fragment, useState, type ReactNode } from "react";
import { branchQueries } from "../../api/branch-deletions.ts";
import { changeKind, changePriority, taskQueries } from "../../api/work.ts";
import { FloatingMenu } from "../../shell/floating-menu.tsx";
import { useToast } from "../../shell/toasts.tsx";
import { KindGlyph, PriorityGlyph } from "../../shell/work/task-state-badge.tsx";
import {
  canBeArchived,
  KIND_NAMES,
  NOT_STARTED,
  PRIORITY_NAMES,
} from "../../shell/work/work-words.ts";
import { DropTaskDialog } from "../../shell/work/drop-task-dialog.tsx";
import { DeleteBranchDialog } from "./delete-branch-dialog.tsx";
import { EditTaskStagesDialog } from "./edit-task-stages-dialog.tsx";
import { MoveTaskDialog } from "./move-task-dialog.tsx";
import { usePlanningActions } from "./planning-actions.tsx";
import { itemOfAction, withActionItems, type RecordAction } from "./record-actions.tsx";
import { useArchiving } from "./use-task-archive.ts";

const PRIORITIES: readonly Priority[] = ["high", "normal", "low"];

/**
 * A Task's "More" menu: first its actions, every button of its page's head (`useTaskActions`), or
 * on its board card what moves it along in planning; then its priority while it hasn't started,
 * its Kind until it has ended, its Stages to edit, Move and Drop until it has ended, and Archive once it has. Move shows even
 * where it is refused, as its window says why. On the Task's page, an ended Task's menu offers
 * Delete branch… too while its branch is known here (spec 5.5, "Deleting merged branches").
 */
export function TaskMenu({
  task,
  actions,
  offersBranchDeletion = false,
  listed,
  goTo = [],
  onReorder,
  reorderLabel,
  moveToTop,
}: {
  readonly task: TaskSummary;
  readonly actions?: readonly RecordAction[];
  /** Whether the menu asks for the Task's branch, which only its page does. */
  readonly offersBranchDeletion?: boolean;
  /**
   * The actions the menu lists, where the page's head and control bar already show the rest (their
   * windows still open from here); all of `actions` when left out.
   */
  readonly listed?: readonly RecordAction[];
  /**
   * The places to go to, which a phone's head doesn't draw as icons: the menu starts with them under
   * a Go to heading.
   */
  readonly goTo?: readonly RecordAction[];
  /** On a phone's board card, starts Reorder: the item shows after the actions, as `reorderLabel`. */
  readonly onReorder?: () => void;
  readonly reorderLabel?: string;
  /**
   * On a board card that hasn't started: what Move to top does, undefined while the card is already
   * first where it can go. Asked only while the menu is open, as it reads the whole column.
   */
  readonly moveToTop?: () => (() => void) | undefined;
}): ReactNode {
  const [open, setOpen] = useState(false);
  // The branch whose window is open, kept while the deletion it makes takes it off the menu.
  const [deletingBranch, setDeletingBranch] = useState<string>();
  const [dropping, setDropping] = useState(false);
  const [editingStages, setEditingStages] = useState(false);
  const [moving, setMoving] = useState(false);
  const queryClient = useQueryClient();
  const showToast = useToast();
  const planningActions = usePlanningActions(task);
  const archiving = useArchiving();
  const prioritising = useMutation({
    mutationFn: (priority: Priority) => changePriority(task.id, priority),
    onSuccess: (changed) => {
      showToast(
        `${changed.title} is now ${PRIORITY_NAMES[changed.priority].toLowerCase()} priority.`,
      );
    },
    onError: (error) => showToast(error.message),
    onSettled: () => queryClient.invalidateQueries(taskQueries.list()),
  });
  const changingKind = useMutation({
    mutationFn: (kind: TaskKind) => changeKind(task.id, kind),
    onSuccess: (changed) => {
      showToast(`${changed.title} is now a ${KIND_NAMES[changed.kind]}.`);
    },
    onError: (error) => showToast(error.message),
    onSettled: () => queryClient.invalidateQueries(taskQueries.list()),
  });
  const ended = task.state === "done" || task.state === "dropped";
  const branch = useQuery({
    ...branchQueries.ofTask(task.id),
    enabled: offersBranchDeletion && ended,
  }).data?.branch;
  const deletableBranch =
    offersBranchDeletion && ended && branch?.known === true ? branch : undefined;
  const movingToTop = open ? moveToTop?.() : undefined;
  const ownItems: MenuItem[] = [
    ...(NOT_STARTED.includes(task.state)
      ? [
          { heading: "Priority" },
          ...PRIORITIES.map((priority) => ({
            icon: <PriorityGlyph priority={priority} size={14} />,
            label: (
              <span className="menu-choice">
                {PRIORITY_NAMES[priority]}
                {priority === task.priority && <Icon name="check" size={14} />}
              </span>
            ),
            onSelect: () => prioritising.mutate(priority),
          })),
          ...(movingToTop
            ? [
                {
                  icon: <Icon name="arrow-up-to-line" size={14} />,
                  label: "Move to top",
                  onSelect: movingToTop,
                },
              ]
            : []),
        ]
      : []),
    // Unlike Priority, the Kind changes in any state until the Task ends.
    ...(ended
      ? []
      : [
          { heading: "Kind" },
          ...TASK_KINDS.map((kind) => ({
            icon: <KindGlyph kind={kind} size={14} />,
            label: (
              <span className="menu-choice">
                {KIND_NAMES[kind]}
                {kind === task.kind && <Icon name="check" size={14} />}
              </span>
            ),
            onSelect: () => {
              if (kind !== task.kind) changingKind.mutate(kind);
            },
          })),
        ]),
    ...(canBeArchived(task)
      ? [
          {
            icon: <Icon name="archive" size={14} />,
            label: "Archive",
            onSelect: () => archiving.mutate(task),
          },
        ]
      : []),
    ...(deletableBranch
      ? [
          {
            icon: <Icon name="git-branch" size={14} />,
            label: "Delete branch…",
            danger: true,
            onSelect: () => setDeletingBranch(deletableBranch.branch),
          },
        ]
      : []),
    ...(task.state === "done" || task.state === "dropped"
      ? []
      : [
          ...(task.state === "shaping"
            ? []
            : [
                {
                  icon: <Icon name="route" size={14} />,
                  label: "Edit Stages for this Task",
                  onSelect: () => setEditingStages(true),
                },
              ]),
          {
            icon: <Icon name="folder-input" size={14} />,
            label: "Move to another Project…",
            onSelect: () => setMoving(true),
          },
          { divider: true },
          {
            icon: <Icon name="x" size={14} />,
            label: "Drop…",
            danger: true,
            onSelect: () => setDropping(true),
          },
        ]),
  ];
  const shownActions = actions ?? planningActions;
  const reorderItems: MenuItem[] =
    onReorder && reorderLabel
      ? [
          {
            icon: <Icon name="arrow-up-down" size={14} />,
            label: reorderLabel,
            onSelect: onReorder,
          },
        ]
      : [];
  const ownMenu = withActionItems(listed ?? shownActions, [...reorderItems, ...ownItems]);
  const goToItems: MenuItem[] =
    goTo.length > 0
      ? [
          { heading: "Go to" },
          ...goTo.map(itemOfAction),
          ...(ownMenu.length > 0 ? [{ divider: true }] : []),
        ]
      : [];
  const items = [...goToItems, ...ownMenu];
  if (items.length === 0 && !shownActions.some(({ dialog }) => dialog)) return null;
  return (
    <>
      {items.length > 0 && (
        <FloatingMenu
          open={open}
          onOpenChange={setOpen}
          align="end"
          width={220}
          title={task.title}
          trigger={
            <IconButton
              size="xs"
              icon={<Icon name="ellipsis" size={14} />}
              label={`More for ${task.title}`}
            />
          }
          items={items}
        />
      )}
      {shownActions.map(
        (action) => action.dialog && <Fragment key={action.key}>{action.dialog}</Fragment>,
      )}
      {dropping && <DropTaskDialog task={task} onClose={() => setDropping(false)} />}
      {deletingBranch !== undefined && (
        <DeleteBranchDialog
          owner={{ kind: "task", taskId: task.id }}
          branch={deletingBranch}
          onClose={() => setDeletingBranch(undefined)}
        />
      )}
      {moving && <MoveTaskDialog task={task} onClose={() => setMoving(false)} />}
      {editingStages && (
        <EditTaskStagesDialog task={task} onClose={() => setEditingStages(false)} />
      )}
    </>
  );
}
