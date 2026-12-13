import type { UseMutationResult } from "@tanstack/react-query";
import { TASK_KINDS, type Idea, type Task, type TaskKind } from "@the-office/contracts";
import { Icon, SplitButton, type ButtonProps } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { useToast } from "../../shell/toasts.tsx";
import { ShapeIdeaDialog, type IdeaShapeChoice } from "../../shell/work/shape-idea-dialog.tsx";
import { KindGlyph } from "../../shell/work/task-state-badge.tsx";
import { useIdeaPlanning } from "../../shell/work/use-idea-planning.ts";
import { usePlanner } from "../../shell/work/use-planner.ts";
import {
  actionToneClassName,
  RecordActions,
  type ActionTone,
  type RecordAction,
} from "./record-actions.tsx";
import { useShaper } from "./use-shaper.ts";
import { useShaping, useShapingIntoInitiative } from "./use-shaping.ts";

/** What a new Idea can become as a Task: one in Backlog, or one planned at once. */
type IdeaAction = "shape" | "plan";

interface IdeaActionWords {
  readonly label: string;
  readonly icon: string;
  readonly tone: ActionTone;
  /** Takes the Project's id, and for shaping the Kind. */
  readonly mutation: UseMutationResult<Task, Error, IdeaShapeChoice>;
}

/** The Kinds the Shape split button's menu offers, each shaping a Task of that Kind. */
const SHAPE_INTO_WORDS: Readonly<Record<TaskKind, string>> = {
  feature: "Shape into a Feature Task",
  bug: "Shape into a Bug Task",
  chore: "Shape into a Chore Task",
};

/**
 * A new Idea's shaping actions (spec screens/ideas.md, "Idea card"): Shape into a Task with every
 * Kind, Plan as a Task with the Planner, and Shape into an Initiative with the shaper, plus the
 * "Which Project is the Task in?" window an Office-wide Idea opens. The options are the buttons and
 * the More menu's items alike.
 */
export function useIdeaShapingActions(
  idea: Idea,
  size: ButtonProps["size"] = "sm",
): { readonly options: readonly RecordAction[]; readonly dialog: ReactNode } {
  /** The button whose Project the user is choosing, for an Office-wide Idea. */
  const [choosingFor, setChoosingFor] = useState<IdeaAction>();
  /** The Kind the Idea is being shaped as while its Project is chosen. */
  const [shapingKind, setShapingKind] = useState<TaskKind>("feature");
  const showToast = useToast();
  const planner = usePlanner();
  const shaping = useShaping(idea);
  const planning = useIdeaPlanning(idea);
  const shaper = useShaper();
  const shapingIntoInitiative = useShapingIntoInitiative(idea);
  const actions: Readonly<Record<IdeaAction, IdeaActionWords>> = {
    shape: { label: "Shape into a Task", icon: "list-checks", tone: "go", mutation: shaping },
    plan: {
      label: `Plan as a Task with ${planner?.card.name ?? "whoever holds Plans"}`,
      icon: "map",
      tone: "plan",
      mutation: planning,
    },
  };
  const offered: readonly IdeaAction[] = planner ? ["shape", "plan"] : ["shape"];
  const choose = (action: IdeaAction, kind?: TaskKind): void => {
    const { mutation } = actions[action];
    setShapingKind(kind ?? "feature");
    if (idea.projectId === null) setChoosingFor(action);
    else {
      mutation.mutate(
        { projectId: idea.projectId, ...(kind && { kind }) },
        { onError: (error) => showToast(error.message) },
      );
    }
  };
  const options: RecordAction[] = [
    ...offered.map((action): RecordAction => {
      const { label, icon, tone, mutation } = actions[action];
      return {
        key: action,
        label,
        icon,
        tone,
        pending: mutation.isPending,
        onSelect: () => choose(action, action === "shape" ? "feature" : undefined),
        // One click still shapes a Feature; the arrow offers every Kind.
        ...(action === "shape" && {
          control: (
            <SplitButton
              size={size}
              className={actionToneClassName(tone, "secondary")}
              iconLeft={<Icon name={icon} size={14} />}
              loading={mutation.isPending}
              onClick={() => choose("shape", "feature")}
              menuLabel="Shape into a Task of another Kind"
              menuWidth={220}
              items={TASK_KINDS.map((kind) => ({
                label: SHAPE_INTO_WORDS[kind],
                icon: <KindGlyph kind={kind} size={14} />,
                onSelect: () => choose("shape", kind),
              }))}
            >
              {label}
            </SplitButton>
          ),
        }),
      };
    }),
    {
      key: "shape-into-initiative",
      label: shaper
        ? `Shape into an Initiative with ${shaper.card.name}`
        : "Shape into an Initiative",
      icon: "flag",
      tone: "plan",
      pending: shapingIntoInitiative.isPending,
      onSelect: () => shapingIntoInitiative.mutate(),
    },
  ];
  const dialog = choosingFor && (
    <ShapeIdeaDialog
      idea={idea}
      shaping={actions[choosingFor].mutation}
      {...(choosingFor === "shape" && { kind: shapingKind })}
      actionLabel={actions[choosingFor].label}
      onClose={() => setChoosingFor(undefined)}
    />
  );
  return { options, dialog };
}

/** A new Idea's shaping actions as buttons, where the Idea shows without its card. */
export function IdeaShapingActions({
  idea,
  size = "sm",
  className,
}: {
  readonly idea: Idea;
  readonly size?: ButtonProps["size"];
  readonly className?: string;
}): ReactNode {
  const { options, dialog } = useIdeaShapingActions(idea, size);
  return (
    <>
      <RecordActions
        actions={options}
        size={size}
        align="start"
        {...(className !== undefined && { className })}
      />
      {dialog}
    </>
  );
}
