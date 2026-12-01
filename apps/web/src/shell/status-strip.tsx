import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { countedTokens, type FireAlarmOnNow, type Now } from "@the-office/contracts";
import { Icon, usePhone } from "@the-office/ui";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { nowQueries } from "../api/notifications.ts";
import { ActivityFigure } from "./activity/activity-figure.tsx";
import { tokensShort } from "./conversation/context-words.ts";
import { alarmFigureWords } from "./fire-alarm/fire-alarm-words.ts";
import { useFireAlarmReview } from "./fire-alarm/fire-alarm-review.tsx";
import {
  desksInUseShown,
  fullestFiveHour,
  meterFilled,
  needsYouWords,
  percentWords,
  resetMomentWords,
  usageFigureLabel,
  usageTone,
} from "./notifications/now-words.ts";
import { OfficeMessages, useOfficeMessages } from "./notifications/office-messages-slot.tsx";
import { useUsageWindows } from "./notifications/use-usage-windows.ts";
import { useNeedsYou } from "./notifications/use-needs-you.ts";
import { useNeedsYouPanel } from "./notifications/use-needs-you-panel.ts";
import { useWaitingForYou } from "./notifications/use-waiting-for-you.ts";
import { StripFigure, StripLabel } from "./strip-figure.tsx";
import { TokenInfo } from "./token-count.tsx";
import { FiguresSheet } from "./figures-sheet.tsx";
import { UsageFigure, UsageMeter } from "./usage-figure.tsx";
import { WorkstationFigure } from "./workstation/workstation-figure.tsx";

/**
 * The Office-wide figures under the top bar (spec §4, docs/design/status-strip.html), live from
 * `now.changed`, each a label over its value. On the left, never hidden: Needs you in the Projects
 * shown, which opens the Needs you panel, Activity, which opens its page, the usage windows, desks
 * in use and tokens today, then the fire alarm while it is on, its desks at 0. The strip alone draws
 * the separators between figures (CSS hides one a figure not yet read
 * leaves stranded). On the right the Workstation figure (polled on its own, so it shows while Now
 * loads) and one slot of a fixed width for what The Office tells the user. The strip lays itself
 * out by its own width (`@container strip`).
 */
export function StatusStrip(): ReactNode {
  const now = useQuery(nowQueries.now()).data;
  // Chosen by the hook and not by CSS: both rows drawn would name each button twice.
  const phone = usePhone();
  return (
    <div className="shell-strip" role="status" aria-label="Status strip">
      {phone ? (
        <PhoneStripRow now={now} />
      ) : (
        <div className="shell-strip-row">
          {now && <Figures now={now} />}
          {now?.fireAlarm && <AlarmFigure alarm={now.fireAlarm} />}
          <span className="shell-grow" />
          <WorkstationFigure />
          <OfficeMessagesSlot />
        </div>
      )}
    </div>
  );
}

function Figures({ now }: { readonly now: Now }): ReactNode {
  const inUse = desksInUseShown(now);
  return (
    <div className="shell-strip-figures">
      <NeedsYouFigure />
      <span className="shell-strip-separator" />
      <ActivityFigure />
      <span className="shell-strip-separator" />
      <UsageFigure now={now} />
      <span className="shell-strip-separator" />
      <StripFigure
        label={<StripLabel long="Desks in use" short="Desks" />}
        value={
          <>
            <span className={`shell-dot ${inUse > 0 ? "running" : "idle"}`} />
            <b>{inUse}</b>
            <span className="shell-strip-faint">/ {now.desks.limit}</span>
          </>
        }
        action={{ kind: "text", title: `${inUse} of ${now.desks.limit} desks in use` }}
      />
      <span className="shell-strip-separator" />
      <StripFigure
        label={<StripLabel long="Tokens today" short="Tokens" />}
        value={
          <>
            <b>{tokensShort(countedTokens(now.tokensToday))}</b>
            <TokenInfo tokens={now.tokensToday} />
          </>
        }
        action={{ kind: "text" }}
      />
    </div>
  );
}

/**
 * The one figure the Project filter narrows, saying how many more wait in other Projects. It is an
 * alert while something waits in the Projects shown, a softer tint while only other Projects have
 * something, and quiet otherwise; it pops once each time the count goes up. Beside its number, a
 * small count of what is Waiting for you in the Projects shown, which never changes the tone, the
 * pop or the live dot.
 */
function NeedsYouFigure(): ReactNode {
  const needsYouPanel = useNeedsYouPanel();
  const needsYou = useNeedsYou();
  const waiting = useWaitingForYou()?.shown.length ?? 0;
  const pops = useRises(needsYou?.shown.length);
  if (!needsYou) return null;
  const count = needsYou.shown.length;
  const { elsewhere } = needsYou;
  const tone = count > 0 ? " alert" : elsewhere > 0 ? " elsewhere" : "";
  // Two classes with the same pop under different animation names, swapped on each rise, so the
  // browser replays it without remounting the button, which would take its focus away.
  const pop = pops === 0 ? "" : pops % 2 === 1 ? " pop" : " pop-again";
  const waitingName = `${waiting} waiting for you`;
  const name = [
    `${count} ${needsYouWords(count)}`,
    elsewhere > 0 && `${elsewhere} more in other Projects`,
    waiting > 0 && waitingName,
  ]
    .filter((part) => part !== false)
    .join(", ");
  return (
    <StripFigure
      className={`shell-strip-needs-you${tone}${pop}`}
      label={
        <>
          {count > 0 && <span className="live-dot" aria-hidden="true" />}
          Needs you
        </>
      }
      value={
        <>
          <b>{count}</b>
          {waiting > 0 && (
            <span className="shell-strip-faint shell-strip-waiting" title={waitingName}>
              <span className="shell-strip-roomy">· {waiting} waiting</span>
              <span className="shell-strip-tight">·{waiting}</span>
            </span>
          )}
          {elsewhere > 0 && (
            <span className="shell-strip-faint" title={`${elsewhere} more in other Projects`}>
              <span className="shell-strip-roomy">+{elsewhere} in other Projects</span>
              <span className="shell-strip-tight">+{elsewhere}</span>
            </span>
          )}
        </>
      }
      action={{ kind: "button", name, onClick: needsYouPanel.open }}
    />
  );
}

/** How many times `value` has gone up since it was first known, so the first load is no rise. */
function useRises(value: number | undefined): number {
  const previous = useRef(value);
  const [rises, setRises] = useState(0);
  useEffect(() => {
    if (value === undefined) return;
    if (previous.current !== undefined && value > previous.current) setRises((count) => count + 1);
    previous.current = value;
  }, [value]);
  return rises;
}

/**
 * While the alarm is on, after Tokens today: why Desks in use reads 0 under ASAP, or how a softer
 * way stops; it opens the all clear's review.
 */
function AlarmFigure({ alarm }: { readonly alarm: FireAlarmOnNow }): ReactNode {
  const review = useFireAlarmReview();
  const navigate = useNavigate();
  const words = alarmFigureWords(alarm);
  return (
    <StripFigure
      className="shell-strip-alarm"
      label={
        <>
          <Icon name="siren" size={11} />
          Fire alarm
        </>
      }
      value={
        <b>
          <span className="shell-strip-roomy">{words}</span>
          <span className="shell-strip-tight">On</span>
        </b>
      }
      action={{
        kind: "button",
        name: `Fire alarm: ${words}. See what will resume, then give the all clear`,
        onClick: () => {
          review.open();
          void navigate({ to: "/" });
        },
      }}
    />
  );
}

/** The slot of the wide strip: what The Office tells the user, while there is something. */
function OfficeMessagesSlot(): ReactNode {
  const told = useOfficeMessages();
  return told && <OfficeMessages {...told} />;
}

/**
 * On a phone the strip is one row of 40px: Activity, the fullest engine's 5-hour window and a
 * chevron, both the window and the chevron opening the figures sheet with every other figure.
 * Words the width leaves out stay in the DOM (`shell-strip-from-420`, `-460`). Needs you is only
 * on the tab bar; its row is in the sheet.
 */
function PhoneStripRow({ now }: { readonly now: Now | undefined }): ReactNode {
  const [sheetOpen, setSheetOpen] = useState(false);
  const told = useOfficeMessages();
  const alarm = now?.fireAlarm ?? null;
  return (
    <div className="shell-strip-phone">
      {now && (
        <>
          <ActivityFigure phone />
          <PhoneUsageFigure now={now} onOpen={() => setSheetOpen(true)} />
        </>
      )}
      <span className="shell-grow" />
      <button
        type="button"
        className={`shell-strip-all${alarm ? " alarm" : ""}`}
        aria-label="Every figure and the Office Notifications"
        aria-haspopup="dialog"
        aria-expanded={sheetOpen}
        onClick={() => setSheetOpen(true)}
      >
        <Icon name="chevron-down" size={16} />
        {told && <span className="shell-strip-all-dot" aria-hidden="true" />}
      </button>
      <FiguresSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        now={now}
        messages={told}
      />
    </div>
  );
}

/** The fullest engine's 5-hour window: meter and %, its 7-day % and its reset by the width. */
function PhoneUsageFigure({
  now,
  onOpen,
}: {
  readonly now: Now;
  readonly onOpen: () => void;
}): ReactNode {
  const windows = useUsageWindows(now);
  const fullest = fullestFiveHour(windows);
  if (!fullest) return null;
  const tone = usageTone(fullest.fiveHour);
  const resets = resetMomentWords(fullest.fiveHour.resetsAt);
  return (
    <StripFigure
      className="shell-strip-usage"
      label="5h"
      value={
        <>
          <UsageMeter reading={{ filled: meterFilled(fullest.fiveHour), tone }} />
          <b data-tone={tone}>{percentWords(fullest.fiveHour)}</b>
          <span className="shell-strip-faint shell-strip-from-420">
            · 7d {percentWords(fullest.sevenDay)}
          </span>
          {resets && <span className="shell-strip-faint shell-strip-from-460">{resets}</span>}
        </>
      }
      action={{ kind: "button", name: usageFigureLabel(windows), onClick: onOpen }}
    />
  );
}
