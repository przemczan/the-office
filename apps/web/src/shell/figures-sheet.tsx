import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { countedTokens, type Now } from "@the-office/contracts";
import { Dialog, Icon, Sheet, SheetAction } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { workstationQueries } from "../api/workstation.ts";
import { useActivityPanel } from "./activity/use-activity-panel.ts";
import { activityQueries } from "../api/activity.ts";
import { activityFigureName } from "./activity/activity-figure.tsx";
import { tokensShort } from "./conversation/context-words.ts";
import { alarmFigureWords } from "./fire-alarm/fire-alarm-words.ts";
import { useFireAlarmReview } from "./fire-alarm/fire-alarm-review.tsx";
import { desksInUseShown, needsYouWords } from "./notifications/now-words.ts";
import {
  OfficeMessageList,
  type useOfficeMessages,
} from "./notifications/office-messages-slot.tsx";
import { useNeedsYou } from "./notifications/use-needs-you.ts";
import { useNeedsYouPanel } from "./notifications/use-needs-you-panel.ts";
import { useUsageWindows } from "./notifications/use-usage-windows.ts";
import { EngineUsage } from "./usage-figure.tsx";
import { useWorkstationHistory } from "./workstation/workstation-history.ts";
import { WorkstationPanel } from "./workstation/workstation-panel.tsx";
import { coresWords, MEASURING, percentWords } from "./workstation/workstation-words.ts";
import "./workstation/workstation.css";

/**
 * The phone's figures sheet, "Status strip": every figure the wide strip shows, each a 48px row,
 * then the Office Notifications. Pressing a row closes the sheet, then opens what the wide figure
 * opens (Needs you's panel, Activity's panel, the all clear's review, the Workstation window);
 * Desks in use and Tokens today open nothing, as they don't on the wide strip, and each engine's
 * windows are shown whole. It stays mounted with the strip so the Workstation's history is kept.
 */
export function FiguresSheet({
  open,
  onClose,
  now,
  messages,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly now: Now | undefined;
  readonly messages: ReturnType<typeof useOfficeMessages>;
}): ReactNode {
  const needsYouPanel = useNeedsYouPanel();
  const activityPanel = useActivityPanel();
  const review = useFireAlarmReview();
  const navigate = useNavigate();
  const needsYou = useNeedsYou();
  const activity = useQuery(activityQueries.list()).data;
  const windows = useUsageWindows(now ?? { usageWindows: [] });
  const { data: load, dataUpdatedAt, isError } = useQuery(workstationQueries.load());
  const history = useWorkstationHistory(load, dataUpdatedAt);
  const [workstationOpen, setWorkstationOpen] = useState(false);
  const then = (action: () => void) => (): void => {
    onClose();
    action();
  };
  const alarm = now?.fireAlarm;
  const count = needsYou?.shown.length;
  const workstation = load && !isError ? load : undefined;
  return (
    <>
      <Sheet open={open} title="Status strip" onClose={onClose}>
        <div className="shell-figures">
          {alarm && (
            <SheetAction
              danger
              onSelect={then(() => {
                review.open();
                void navigate({ to: "/" });
              })}
            >
              <Icon name="siren" size={18} />
              <span className="shell-figures-label">
                Fire alarm: {alarmFigureWords(alarm)}. See what will resume
              </span>
            </SheetAction>
          )}
          {count !== undefined && (
            <SheetAction onSelect={then(needsYouPanel.open)}>
              <span className="shell-figures-label">Needs you</span>
              <b>{count}</b>
              <span className="shell-strip-faint">{needsYouWords(count)}</span>
            </SheetAction>
          )}
          {activity && (
            <SheetAction onSelect={then(activityPanel.open)}>
              <span className="shell-figures-label" title={activityFigureName(activity)}>
                Activity
              </span>
              <b>{activity.count}</b>
            </SheetAction>
          )}
          {windows.length > 0 && (
            <section className="shell-figures-usage" aria-label="Usage by engine">
              <p className="sheet-heading-row">5-hour and 7-day windows</p>
              <div className="shell-usage-list">
                <ul>
                  {windows.map((engine) => (
                    <EngineUsage key={engine.engineId} windows={engine} />
                  ))}
                </ul>
              </div>
            </section>
          )}
          {now && (
            <>
              <div className="shell-figures-row">
                <span className="shell-figures-label">Desks in use</span>
                <b>{desksInUseShown(now)}</b>
                <span className="shell-strip-faint">/ {now.desks.limit}</span>
              </div>
              <div className="shell-figures-row">
                <span className="shell-figures-label">Tokens today</span>
                <b>{tokensShort(countedTokens(now.tokensToday))}</b>
              </div>
            </>
          )}
          {workstation && (
            <SheetAction onSelect={then(() => setWorkstationOpen(true))}>
              <Icon name="cpu" size={18} />
              <span className="shell-figures-label">Workstation</span>
              <b>{workstation.cpu.use ? percentWords(workstation.cpu.use.percent) : MEASURING}</b>
              <span className="shell-strip-faint">{coresWords(workstation.cpu.cores)}</span>
            </SheetAction>
          )}
          {messages && <OfficeMessageList {...messages} />}
        </div>
      </Sheet>
      {workstationOpen && workstation && (
        <Dialog size="medium" title="Workstation" onClose={() => setWorkstationOpen(false)}>
          <WorkstationPanel load={workstation} history={history} />
        </Dialog>
      )}
    </>
  );
}
