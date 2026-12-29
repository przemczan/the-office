import type { ConnectedDevice } from "@the-office/contracts";
import { Button, Icon } from "@the-office/ui";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { watchEmulatorScreen } from "../../api/emulator-screen.ts";
import { useTabVisible } from "../../shell/use-tab-visible.ts";
import { useClock } from "../../shell/use-clock.ts";
import {
  APP_REACHES,
  APP_REACHES_WHAT,
  EMULATOR_SCREEN,
  HIDE_SCREEN,
  SCREEN_ENDED,
  SCREEN_LOST,
  SCREEN_SHOWS,
  SCREEN_WAITS,
  WATCH_ONLY,
  WATCH_SCREEN,
  recordingWords,
} from "./device-words.ts";
import "./emulator-screen.css";

// The Android emulator's screen under its row (spec screens/task-page.md, "The Android emulator";
// 2.13.1, "Its screen").

export function WatchScreenButton({
  watched,
  onToggle,
}: {
  readonly watched: boolean;
  readonly onToggle: () => void;
}): ReactNode {
  return (
    <Button
      size="sm"
      variant="secondary"
      iconLeft={<Icon name={watched ? "eye-off" : "eye"} size={14} />}
      aria-expanded={watched}
      onClick={onToggle}
    >
      {watched ? HIDE_SCREEN : WATCH_SCREEN}
    </Button>
  );
}

type ScreenState = "waiting" | "showing" | "lost" | "ended";

const NOTES: Readonly<Record<Exclude<ScreenState, "showing">, string>> = {
  waiting: SCREEN_WAITS,
  lost: SCREEN_LOST,
  ended: SCREEN_ENDED,
};

/** To watch only: the screen takes no click and no key. */
export function EmulatorScreen({
  emulator,
  reads,
}: {
  readonly emulator: ConnectedDevice;
  /** Whether it is in view: nothing is read while it isn't, nor while the page's tab is hidden. */
  readonly reads: boolean;
}): ReactNode {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [connection, setConnection] = useState<ScreenState>("waiting");
  const [turned, setTurned] = useState(false);
  const state = emulator.state === "disconnected" ? "ended" : connection;
  const recordingSince = state === "ended" ? null : (emulator.emulator?.recordingSince ?? null);
  const watching = useTabVisible() && reads && state !== "ended";

  useEffect(() => {
    if (!watching) return;
    let current = true;
    const stop = watchEmulatorScreen(emulator.id, {
      async draw(png) {
        const picture = await createImageBitmap(new Blob([png], { type: "image/png" }));
        if (current && canvas.current !== null) {
          drawPicture(canvas.current, picture);
          setTurned(picture.width > picture.height);
        }
        picture.close();
      },
      shown: () => setConnection("showing"),
      lost: () => setConnection("lost"),
      ended: () => setConnection("ended"),
    });
    return () => {
      current = false;
      stop();
    };
  }, [emulator.id, watching]);

  return (
    <div className="emulator-screen">
      <div className="emulator-screen-phone" data-state={state} data-turned={turned || undefined}>
        <canvas ref={canvas} role="img" aria-label={EMULATOR_SCREEN} />
        {state !== "showing" && (
          <p className="emulator-screen-note" role="status">
            {state === "waiting" && <span className="devices-loader" aria-hidden="true" />}
            {NOTES[state]}
          </p>
        )}
      </div>
      <div className="emulator-screen-facts">
        {state === "showing" && <p className="emulator-screen-live">{SCREEN_SHOWS}</p>}
        {recordingSince !== null && <Recording since={recordingSince} />}
        {state !== "ended" && <p>{WATCH_ONLY}</p>}
        <div>
          <h4>{APP_REACHES}</h4>
          <p>{APP_REACHES_WHAT}</p>
        </div>
      </div>
    </div>
  );
}

/** Counts up while an Agent records the screen. */
function Recording({ since }: { readonly since: string }): ReactNode {
  return (
    <p className="emulator-screen-live" data-recording>
      {recordingWords(since, useClock(1000))}
    </p>
  );
}

function drawPicture(canvas: HTMLCanvasElement, picture: ImageBitmap): void {
  // Setting a size clears the canvas, which would flicker with each picture.
  if (canvas.width !== picture.width) canvas.width = picture.width;
  if (canvas.height !== picture.height) canvas.height = picture.height;
  canvas.getContext("2d")?.drawImage(picture, 0, 0);
}
