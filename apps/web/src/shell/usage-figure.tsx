import type { Now } from "@the-office/contracts";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  meterFilled,
  percentWords,
  resetMomentWords,
  usageFigureLabel,
  usageFigureWords,
  usageTone,
  type NamedUsageWindows,
  type UsageReading,
  type UsageWindow,
} from "./notifications/now-words.ts";
import { useUsageWindows } from "./notifications/use-usage-windows.ts";
import { StripFigure, StripLabel } from "./strip-figure.tsx";
import { useClosedFromOutside } from "./use-closed-from-outside.ts";
import { usePlacedList } from "./use-placed-list.ts";

/**
 * The strip's Usage windows figure, small however many engines were read: nothing until one is,
 * then two rows, the 5-hour window over the 7-day one, each a meter and % per engine (one engine's
 * with wider meters and its reset, past three the highest of each window). Each % and meter turns
 * amber when nearly used and red when used up, by its own window. A press opens Usage by engine,
 * each engine's windows with their resets.
 */
export function UsageFigure({ now }: { readonly now: Pick<Now, "usageWindows"> }): ReactNode {
  const windows = useUsageWindows(now);
  const [open, setOpen] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const anchor = useClosedFromOutside(open, setOpen, list);
  usePlacedList(open, anchor, list, "start");
  const figure = usageFigureWords(windows);
  if (!figure) return null;
  const { columns, fiveHourEnd } = figure;
  return (
    <div ref={anchor} className="shell-strip-anchor">
      <StripFigure
        className="shell-strip-usage"
        label={
          <>
            <StripLabel long="Usage windows" short="Usage" />
            {figure.detail && <span className="shell-strip-roomy">· {figure.detail}</span>}
          </>
        }
        value={
          <span
            className={`shell-strip-windows${figure.shows === "one" ? " one" : ""}`}
            style={{ "--columns": columns.length + (fiveHourEnd ? 1 : 0) } as CSSProperties}
          >
            <span className="shell-strip-window-name">5h</span>
            {columns.map((column, index) => (
              <Reading key={index} reading={column.fiveHour} />
            ))}
            {fiveHourEnd && (
              <span className="shell-strip-window-end" data-tone={fiveHourEnd.tone}>
                <span className="shell-strip-roomy">{fiveHourEnd.words}</span>
              </span>
            )}
            <span className="shell-strip-window-name">7d</span>
            {columns.map((column, index) => (
              <Reading key={index} reading={column.sevenDay} />
            ))}
            {fiveHourEnd && <span />}
          </span>
        }
        action={{
          kind: "button",
          name: usageFigureLabel(windows),
          expanded: open,
          onClick: () => setOpen(!open),
        }}
      />
      {open &&
        // On the page's body, as the strip clips what leaves it.
        createPortal(
          <div
            ref={list}
            role="dialog"
            aria-label="Usage by engine"
            className="floating-menu shell-usage-list"
          >
            <ul>
              {windows.map((engine) => (
                <EngineUsage key={engine.engineId} windows={engine} />
              ))}
            </ul>
          </div>,
          document.body,
        )}
    </div>
  );
}

function Reading({ reading }: { readonly reading: UsageReading }): ReactNode {
  return (
    <span className="shell-strip-reading" title={reading.title}>
      <UsageMeter reading={reading} />
      <b data-tone={reading.tone}>{reading.percent}</b>
    </span>
  );
}

export function UsageMeter({
  reading,
}: {
  readonly reading: Pick<UsageReading, "filled" | "tone">;
}): ReactNode {
  return (
    <span className="shell-strip-meter" data-tone={reading.tone} aria-hidden="true">
      <i style={{ width: `${reading.filled}%` }} />
    </span>
  );
}

export function EngineUsage({ windows }: { readonly windows: NamedUsageWindows }): ReactNode {
  return (
    <li>
      <span className="shell-usage-engine">{windows.engineName}</span>
      <WindowUse name="5h" window={windows.fiveHour} />
      <WindowUse name="7d" window={windows.sevenDay} />
    </li>
  );
}

function WindowUse({
  name,
  window,
}: {
  readonly name: string;
  readonly window: UsageWindow;
}): ReactNode {
  const resets = resetMomentWords(window.resetsAt);
  const tone = usageTone(window);
  return (
    <span className="shell-usage-window">
      <span>{name}</span>
      <UsageMeter reading={{ filled: meterFilled(window), tone }} />
      <b data-tone={tone}>{percentWords(window)}</b>
      {resets && <span className="shell-strip-faint">{resets}</span>}
    </span>
  );
}
