import type { Task } from "@the-office/contracts";
import type { ReactNode } from "react";
import { useWidePage } from "../../shell/use-page-width.ts";
import { usePlanner } from "../../shell/work/use-planner.ts";
import { CommitMessageBlock } from "./commit-message-block.tsx";
import { DescriptionBlock, DescriptionSections } from "./description-block.tsx";
import { DevicesBlock } from "./devices-block.tsx";
import { HistoryBlock } from "./history-block.tsx";
import { DefinitionOfDoneBlock, PlanBlock } from "./planning-parts.tsx";

/**
 * The Task's Overview, top to bottom: what the user wants, how, what must be true, the message of
 * the one commit it lands as, the devices its run environment reaches, and its History. What it
 * runs on is the Engine tab's. A wide page lays the long text beside a second column with the
 * Description's sections, Devices and History; both columns are there at any width, so the
 * Description's draft survives the page changing tier.
 */
export function TaskRecord({ task }: { readonly task: Task }): ReactNode {
  // It starts a sentence here.
  const planner = usePlanner()?.card.name ?? "Whoever holds Plans";
  const wide = useWidePage();
  return (
    <section className={wide ? "task-record task-record-split" : "task-record"} aria-label="Record">
      <div className="task-record-main">
        <DescriptionBlock task={task} withSections={!wide} />
        <PlanBlock task={task} planner={planner} />
        <DefinitionOfDoneBlock task={task} planner={planner} />
        <CommitMessageBlock task={task} />
      </div>
      <div className="task-record-second">
        {wide && (
          <div className="task-record-sections">
            <DescriptionSections task={task} />
          </div>
        )}
        <DevicesBlock task={task} />
        <HistoryBlock record={{ kind: "task", id: task.id }} />
      </div>
    </section>
  );
}
