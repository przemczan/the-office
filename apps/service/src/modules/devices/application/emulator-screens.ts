import { Injectable, Logger } from "@nestjs/common";
import type { RunningEmulator } from "../ports/android-emulators.js";
import { TaskEmulators } from "./task-emulators.js";

/** Who watches an emulator's screen. */
export interface ScreenWatcher {
  /** The screen as it is now, a PNG. */
  picture(png: Uint8Array): void;
  /** The last call: the emulator ended, or its screen was lost while it runs on. */
  over(why: "emulator-ended" | "screen-lost"): void;
}

interface WatchedScreen {
  readonly watchers: Set<ScreenWatcher>;
  newest: Uint8Array | undefined;
  stop: () => void;
}

/**
 * The emulators' screens (spec §2.13.1, "Its screen"): one stream for each emulator, from its first
 * watcher to its last, shared by all of them. Watching isn't use, so it touches nothing else.
 */
@Injectable()
export class EmulatorScreens {
  private readonly logger = new Logger(EmulatorScreens.name);
  private readonly screens = new Map<string, WatchedScreen>();

  constructor(private readonly emulators: TaskEmulators) {}

  /** Answers how to stop watching; undefined when no such emulator runs with Android up. */
  async watch(id: string, watcher: ScreenWatcher): Promise<(() => void) | undefined> {
    const emulator = await this.emulators.running(id);
    if (emulator === undefined) return undefined;
    const screen = this.screens.get(id) ?? this.follow(id, emulator);
    screen.watchers.add(watcher);
    if (screen.newest !== undefined) watcher.picture(screen.newest);
    return () => {
      if (!screen.watchers.delete(watcher) || screen.watchers.size > 0) return;
      this.forget(id, screen);
      screen.stop();
    };
  }

  private follow(id: string, emulator: RunningEmulator): WatchedScreen {
    const screen: WatchedScreen = {
      watchers: new Set(),
      newest: undefined,
      stop: () => undefined,
    };
    this.screens.set(id, screen);
    screen.stop = emulator.followScreen({
      picture: (png) => {
        screen.newest = png;
        for (const watcher of screen.watchers) watcher.picture(png);
      },
      lost: () => {
        this.forget(id, screen);
        this.tellOver(id, screen).catch((error: unknown) => {
          this.logger.error(
            `Who watched the emulator ${id} wasn't told its screen is over.`,
            error,
          );
        });
      },
    });
    return screen;
  }

  private async tellOver(id: string, { watchers }: WatchedScreen): Promise<void> {
    const emulator = await this.emulators.running(id).catch(() => undefined);
    const why = emulator === undefined ? "emulator-ended" : "screen-lost";
    const told = [...watchers];
    watchers.clear();
    for (const watcher of told) watcher.over(why);
  }

  private forget(id: string, screen: WatchedScreen): void {
    if (this.screens.get(id) === screen) this.screens.delete(id);
  }
}
