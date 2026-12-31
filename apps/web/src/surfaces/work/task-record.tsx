import type { Task } from "@the-office/contracts";
import type { ReactNode } from "react";
import { usePlanner } from "../../shell/work/use-planner.ts";
import { CheckYourselfBlock } from "./check-yourself-block.tsx";
import { CommitMessageBlock } from "./commit-message-block.tsx";
import { DescriptionBlock } from "./description-block.tsx";
import { DefinitionOfDoneBlock, PlanBlock } from "./planning-parts.tsx";

/**
 * The Task's Overview, top to bottom: what the user wants, how, what must be true, what is left to
 * the user to check once it is Done, and the message of the one commit it lands as. What it runs on,
 * the devices its run environment reaches and its History are tabs of their own.
 */
export function TaskRecord({ task }: { readonly task: Task }): ReactNode {
  // It starts a sentence here.
  const planner = usePlanner()?.card.name ?? "Whoever holds Plans";
  return (
    <section className="task-record" aria-label="Record">
      <DescriptionBlock task={task} />
      <PlanBlock task={task} planner={planner} />
      <DefinitionOfDoneBlock task={task} planner={planner} />
      <CheckYourselfBlock task={task} />
      <CommitMessageBlock task={task} />
    </section>
  );
}
