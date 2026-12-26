import { ROUTINE_CAP } from "@the-office/contracts";
import { useId, type ReactNode } from "react";
import type { CapReading } from "./routine-words.ts";

/** A part of a Routine's usage cap as a slider, with each engine's use now marked on it. */
export function CapSlider({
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
        <span key={measured} className="routine-note">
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
