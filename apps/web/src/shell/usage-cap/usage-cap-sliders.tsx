import { ROUTINE_CAP, type RoutineEngine, type RoutineUsageCap } from "@the-office/contracts";
import { useId, type ReactNode } from "react";
import { capReadingsOf, type CapReading } from "./cap-readings.ts";
import "./usage-cap-sliders.css";

const CAP_PARTS = [
  { part: "fiveHour", label: "5-hour window" },
  { part: "sevenDay", label: "7-day window" },
  { part: "dailyCap", label: "Daily cap" },
] as const;

/** A slider for each part of a usage cap the engines have a measure for. */
export function UsageCapSliders({
  engines,
  usageCap,
  onChange,
}: {
  readonly engines: readonly RoutineEngine[];
  readonly usageCap: RoutineUsageCap;
  readonly onChange: (usageCap: RoutineUsageCap) => void;
}): ReactNode {
  const readings = capReadingsOf(engines, usageCap);
  return CAP_PARTS.map(({ part, label }) => {
    const measured = readings.filter((reading) => reading.part === part);
    return (
      measured.length > 0 && (
        <CapSlider
          key={part}
          label={label}
          cap={usageCap[part]}
          readings={measured}
          onChange={(cap) => onChange({ ...usageCap, [part]: cap })}
        />
      )
    );
  });
}

/** A part of a usage cap as a slider, with each engine's use now marked on it. */
function CapSlider({
  label,
  cap,
  readings,
  onChange,
}: {
  readonly label: string;
  readonly cap: number;
  readonly readings: readonly CapReading[];
  readonly onChange: (cap: number) => void;
}): ReactNode {
  const id = useId();
  return (
    <div className="cap-slider">
      <div className="cap-slider-head">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id}>{cap}%</output>
      </div>
      <div className="cap-slider-track">
        <input
          id={id}
          type="range"
          min={ROUTINE_CAP.min}
          max={ROUTINE_CAP.max}
          step={ROUTINE_CAP.step}
          value={cap}
          aria-valuetext={`${cap}%`}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        {readings.map(
          ({ label: measured, used }) =>
            used !== null && (
              <span
                key={measured}
                className="cap-slider-use"
                aria-hidden="true"
                style={{ left: `calc(8px + (100% - 16px) * ${alongTheTrack(used)})` }}
              />
            ),
        )}
      </div>
      {readings.map(({ label: measured, used }) => (
        <span key={measured} className="cap-slider-note">
          {measured}: {used === null ? "not read yet" : `${Math.round(used)}% used now`}
        </span>
      ))}
    </div>
  );
}

/** Where a use stands on the slider, from 0 at its lowest cap to 1 at its highest. */
function alongTheTrack(used: number): number {
  const { min, max } = ROUTINE_CAP;
  return (Math.min(Math.max(used, min), max) - min) / (max - min);
}
