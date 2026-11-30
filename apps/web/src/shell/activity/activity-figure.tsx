import { useQuery } from "@tanstack/react-query";
import type { Activity } from "@the-office/contracts";
import type { ReactNode } from "react";
import { activityQueries } from "../../api/activity.ts";
import { StripFigure } from "../strip-figure.tsx";
import { activityCountWords } from "./activity-words.ts";
import { useActivityPanel } from "./use-activity-panel.ts";

/**
 * After Desks in use: everything The Office is running, Office-wide, with a live dot while anything
 * runs; it opens the Activity panel (spec 2.14).
 */
export function ActivityFigure({
  phone = false,
}: {
  /** On the phone's one-row strip: no separator after it, and how many of them are other work. */
  readonly phone?: boolean;
} = {}): ReactNode {
  const activity = useQuery(activityQueries.list()).data;
  const panel = useActivityPanel();
  if (!activity) return null;
  // Its separator comes with it, so the strip shows none twice before the first read.
  return (
    <>
      <StripFigure
        className="shell-strip-activity"
        label={
          <>
            {activity.count > 0 && <span className="live-dot" aria-hidden="true" />}
            Activity
          </>
        }
        value={
          <>
            <b>{activity.count}</b>
            {phone && activity.otherWork.length > 0 && (
              // Out of the DOM never: the strip hides it by its width (shell-strip-from-460).
              <span className="shell-strip-faint shell-strip-from-460">
                · {activity.otherWork.length} other
              </span>
            )}
          </>
        }
        action={{
          kind: "button",
          name: activityFigureName(activity),
          expanded: panel.isOpen,
          onClick: panel.open,
        }}
      />
      {!phone && <span className="shell-strip-separator" />}
    </>
  );
}

/** "Activity: 2 sessions, 1 other running", the figure in words. */
export function activityFigureName(activity: Activity): string {
  return `Activity: ${activityCountWords(activity)}`;
}
